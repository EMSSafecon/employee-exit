/**
 * EMS - EMPLOYEE MANAGEMENT SYSTEM  (Google Apps Script Web App)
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
  // Jo email column O me kahin bhi na mile, uska login aur data is column ke hisab se chalta hai. Khali '' = band
  EMAIL_COLUMN_2: 'Q',
  // TEAM HEAD: in columns me jiski email ho, use admin jaisi screen milti hai, par sirf un rows ki jinme uski email hai.
  // Nayi exit/clearance ka notification bhi aata hai. Approve/Reject nahi kar sakta. Khali [] = band
  HEAD_COLUMNS: ['S', 'U'],

  // ADMIN LOGIN: ye email sabhi ke login ka data dekh sakti hai. Sheet me likhne ki zaroorat nahi.
  // Kai admin comma se: 'hr@x.in,director@x.in'. Khali '' = koi admin nahi
  ADMIN_EMAILS: '',
  // true = har nayi exit/clearance par admin ko mail bhi jaye (roz ki mail limit me se kategi)
  ADMIN_MAIL: false,

  // Team view ke columns (isi tab se). Code ya naam me "Vacant" likha ho to wo jagah khali mani jati hai
  TEAM_COLUMNS: { position: 'A', code: 'B', name: 'C', role: 'D', hq: 'E', division: 'F', state: 'G', head: 'H', joined: 'I' },

  // Submission kahan save ho. ID khali '' = master spreadsheet me hi naya tab
  RESPONSE_SPREADSHEET_ID: '',
  RESPONSE_TAB: 'Exit Form Responses',

  // Clearance form: employee code ki details yahan se aati hain (sirf padha jata hai)
  OLD_SPREADSHEET_ID: '',            // khali '' = master spreadsheet
  OLD_TAB: 'OLD EMPLOYEE DATA',
  OLD_COLUMNS: { code: 'B', name: 'C', hq: 'E', joined: 'I', rsm: 'R', left: 'V', label: 'W' },
  // label = wahi text jo Exit form ke Select Employee me aata hai (master ka column L)
  CLEARANCE_TAB: 'Exit Clearance Responses',
  FILES_FOLDER: 'Employee Exit Attachments',   // Drive me NOC aur baaki files ka folder

  // Submit hone par kis team ko mail jaye. Kai email comma se: 'hr@x.in,it@x.in'
  // Khali '' = koi mail nahi jayega
  TEAM_EMAILS: '',

  FORM_TITLE: 'EMS - Employee Management System',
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

// Clearance form ke khane: [key, sheet ka heading]
const CLEAR_TEXT = [
  ['giftsSubmitted', 'Details of Submitted Gifts'], ['giftsPending', 'Details of Pending Gifts'],
  ['samplesSubmitted', 'Details of Submitted Sample'], ['samplesPending', 'Details of Pending Sample'],
  ['cboPending', 'Pending Acknowledgement on CBO'], ['marketDue', 'Stockiest, Retailers, Market due'], ['advance', 'Advance amount']
];
const CLEAR_YESNO = [
  ['workingBag', 'Working Bag Submitted'], ['travelBag', 'Travel Bag'], ['sampleBag', 'Sample Bag'], ['visualFolder', 'Visual Folder'],
  ['literature', 'Literature & Leaflets'], ['laptop', 'Laptop'], ['mobile', 'Mobile'], ['sim', 'Sim'], ['noc', 'NOC submitted']
];
const CLEAR_HEADERS = ['Timestamp', 'Submitted By', 'Emp Code', 'Emp Name', 'Emp HQ', 'RSM Name', 'Joining Date', 'Left Date', 'Tenure in company']
  .concat(CLEAR_TEXT.map(function (f) { return f[1]; }), CLEAR_YESNO.map(function (f) { return f[1]; }), ['NOC Attachment', 'Other Attachments']);
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const FILE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const REFRESH_MINUTES = 10;      // employee list itni der me apne aap taaza hoti hai
const RESPONSE_HEADERS = ['Timestamp', 'Email', 'Resignation Date', 'Employee', 'Division', 'Reason of Exit'];
const STATUS_COLUMN = 7;         // Exit tab ka column G: admin ka Approved / Rejected

/** Deploy karne se pehle ise EK BAAR Run karein (permission + checking + speed). */
function setup() {
  getSecret_();
  const emails = Object.keys(refreshIndex_()).length;
  statusHeading_(getResponseSheet_());
  getClearanceSheet_();
  getFolder_();
  try {
    const old = refreshOld_();
    console.log(CONFIG.OLD_TAB + ': ' + old.length + ' employees. Pehli row: ' + JSON.stringify(old[0] || 'khali'));
    console.log('Column ' + CONFIG.OLD_COLUMNS.label + ' bhara hai: ' + old.filter(function (p) { return p.label; }).length + ' / ' + old.length);
    if (!old.length) console.warn(CONFIG.OLD_TAB + ' me koi employee code nahi mila. OLD_COLUMNS check karein.');
  } catch (e) {
    console.error('CLEARANCE FORM NAHI CHALEGA: ' + e.message);
  }
  // List pehle se taiyar rakhne wala timer. Purana hata kar ek hi rakhta hai.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'warmUp') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('warmUp').timeBased().everyMinutes(REFRESH_MINUTES).create();
  console.log('Setup OK. Email ID mile: ' + emails + ' | Submission tab: ' + CONFIG.RESPONSE_TAB +
    ' | Mail quota baki: ' + MailApp.getRemainingDailyQuota());
  if (!emails) console.warn('Column ' + CONFIG.EMAIL_COLUMN + ' me koi email nahi mila.');
  const teams = getTeams_();
  const fromQ = Object.keys(teams).filter(function (m) { return teams[m].src === CONFIG.EMAIL_COLUMN_2; });
  console.log('Column ' + CONFIG.EMAIL_COLUMN_2 + ' se chalne wale login: ' + fromQ.length + (fromQ.length ? ' (' + fromQ.slice(0, 20).join(', ') + ')' : ''));
  const heads = Object.keys(getHeads_());
  rememberHeads_(exitRows_().map(function (x) { return x.employee; }));
  console.log('Column ' + CONFIG.HEAD_COLUMNS.join(' aur ') + ' ke team head login: ' + heads.length + (heads.length ? ' (' + heads.slice(0, 30).join(', ') + ')' : ''));
  if (CONFIG.HEAD_COLUMNS.length && !heads.length) console.warn('Column ' + CONFIG.HEAD_COLUMNS.join(' / ') + ' me koi email nahi mili. Wahan naam nahi, email ID honi chahiye.');
  if (adminEmails_().length) console.log('Admin login: ' + adminEmails_().join(', '));
  else console.warn('ADMIN_EMAILS khali hai, isliye admin login band hai. Upar CONFIG me admin ki email likhein.');
}

/** Timer ise chalata hai. Kuch lautata nahi, taki list bahar se na dikhe. */
function warmUp() {
  refreshIndex_();
  try { refreshOld_(); } catch (e) { console.error(e.message); }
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
    createPassword: createPassword, login: login, logout: logout, home: home, submitForm: submitForm,
    clearance: clearance, uploadFile: uploadFile, submitClearance: submitClearance,
    adminHome: adminHome, adminLogin: adminLogin, adminAlerts: adminAlerts, adminSeen: adminSeen, adminDecide: adminDecide,
    pushKey: pushKey, pushOn: pushOn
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
    saveUser_(email, { salt: salt, hash: hash_('pw|' + salt + '|' + password), fails: 0, sessions: [], reqs: old.reqs || [], seen: old.seen });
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
    token: token, email: email, employees: employees, admin: isAdmin_(email) || isHead_(email), lead: isLead_(email), listed: has_(getIndex_(), email),
    divisions: CONFIG.DIVISIONS, notifiesTeam: !!CONFIG.TEAM_EMAILS
  };
}

function requireSession_(token) {
  token = String(token || '');
  const email = token.slice(token.indexOf('.') + 1);
  const user = token.indexOf('.') > 0 && getUser_(email);
  if (!user || (user.sessions || []).indexOf(hash_('ses|' + token)) === -1) throw new Error('SESSION_EXPIRED');
  // Email master sheet (aur admin list) se hat gayi to login bhi band
  if (!isAdmin_(email) && !has_(getIndex_(), email) && !isHead_(email)) throw new Error('SESSION_EXPIRED');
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

/** App ka saara data: employee list, purani entries, team, vacancy aur clearance. */
function home(token) {
  const email = requireSession_(token);
  const out = {
    email: email, employees: employeesFor_(email), divisions: CONFIG.DIVISIONS,
    admin: isAdmin_(email) || isHead_(email), lead: isLead_(email), listed: has_(getIndex_(), email),
    notifiesTeam: !!CONFIG.TEAM_EMAILS, team: teamFor_(email),
    // Admin ka faisla sirf admin screen par dikhta hai
    history: historyFor_(email).map(function (x) { return { email: x.email, at: x.at, date: x.date, employee: x.employee, division: x.division, reason: x.reason }; })
  };
  // Ek hi baar me sab kuch, taki app ko teen baar server na jana pade
  try { out.clearance = clearanceFor_(email); } catch (e) { out.clearanceError = e.message; }
  return out;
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
  const isNew = once_(email, data.requestId, function () {
    const sheet = getResponseSheet_();
    const tz = sheet.getParent().getSpreadsheetTimeZone();
    sheet.appendRow([new Date(), email, Utilities.parseDate(date, tz, 'yyyy-MM-dd'),
      safeText_(employee), division, safeText_(reason)]);
  });
  if (!isNew) return { ok: true, mailFailed: false };
  try { rememberHeads_([employee]); } catch (e) { console.error(e.message); }
  pushAdmins_({ email: email, employee: employee });

  return {
    ok: true,
    mailFailed: !tellTeam_(email, 'Employee Exit - ' + employee + ' (' + division + ')', [
      ['Employee', employee], ['Division', division], ['Resignation Date', date.split('-').reverse().join('/')], ['Reason of Exit', reason]
    ])
  };
}

/** fn ko ek requestId par sirf ek baar chalata hai. Pehle chal chuka ho to false. */
function once_(email, requestId, fn) {
  requestId = String(requestId || newToken_()).slice(0, 40);
  return withLock_(function () {
    const user = getUser_(email);
    const done = user.reqs || [];
    if (done.indexOf(requestId) !== -1) return false;
    fn();
    SpreadsheetApp.flush();
    user.reqs = done.concat(requestId).slice(-40);
    saveUser_(email, user);
    return true;
  });
}

/** Team ko mail. Mail fail ho to false (entry phir bhi save rehti hai). */
function tellTeam_(email, subject, rows) {
  const to = [CONFIG.TEAM_EMAILS].concat(CONFIG.ADMIN_MAIL ? adminEmails_() : []).filter(Boolean).join(',');
  if (!to) return true;
  try {
    MailApp.sendEmail({
      to: to, replyTo: email, subject: subject,
      body: rows.concat([['Submitted by', email]]).map(function (r) { return r[0] + ': ' + (r[1] || '-'); }).join('\n') +
        '\n\nPlease update your records accordingly.'
    });
    return true;
  } catch (e) {
    console.error('Team mail failed: ' + e.message);
    return false;
  }
}

// ------------------------------- CLEARANCE FORM --------------------------------

/** Kinka clearance bharna baaki hai, kinka ho gaya, aur kaun OLD EMPLOYEE DATA me abhi nahi mila. */
function clearance(token) {
  return clearanceFor_(requireSession_(token));
}

function clearanceFor_(email, mine) {
  let state = clearState_(email, mine);
  // Koi na mila ho to 2 minute me ek baar sheet seedhi padho (shayad abhi joda gaya ho)
  const cache = CacheService.getScriptCache();
  if (state.missing.length && !cache.get('OLD_RECHECK')) {
    cache.put('OLD_RECHECK', '1', 120);
    refreshOld_();
    state = clearState_(email, mine);
  }
  return state;
}

/** Clearance tab ki saari rows, ek request me ek hi baar padhi jati hain. */
function clearRows_() {
  if (MEMO_.clear) return MEMO_.clear;
  const codes = {};
  const sheet = getClearanceSheet_(), last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, CLEAR_HEADERS.length).getValues();
  const toIso = isoMaker_(sheet.getParent().getSpreadsheetTimeZone());
  const items = rows.map(function (r) {
    codes[key_(r[2])] = true;
    const item = { email: cleanEmail_(r[1]), at: r[0] instanceof Date ? r[0].getTime() : 0, code: String(r[2]), name: String(r[3]), hq: String(r[4]), rsm: String(r[5]),
      joined: toIso(r[6]), left: toIso(r[7]), tenure: String(r[8]), values: {} };
    CLEAR_TEXT.concat(CLEAR_YESNO).forEach(function (f, i) { item.values[f[0]] = String(r[9 + i]); });
    item.nocFile = !!r[CLEAR_HEADERS.length - 2];
    item.files = String(r[CLEAR_HEADERS.length - 1]).split('\n').filter(Boolean).length;
    return item;
  });
  return MEMO_.clear = { items: items, codes: codes };
}

/** mine = team head ke liye sirf uski team ki entries */
function clearState_(email, mine) {
  mine = mine || function () { return true; };
  const doneCodes = clearRows_().codes;
  const done = clearRows_().items.filter(function (x) { return x.email === email && mine(x); });

  const find = oldMatcher_(), people = {}, missing = [];
  historyFor_(email).filter(mine).forEach(function (exit) {
    const hits = find(exit);
    if (!hits.length) { missing.push({ name: exit.employee, date: exit.date }); return; }
    if (hits.some(function (p) { return doneCodes[key_(p.code)]; })) return;
    hits.forEach(function (p) {
      if (people[key_(p.code)]) return;
      people[key_(p.code)] = { code: p.code, name: p.name, hq: p.hq, rsm: p.rsm, joined: p.joined, left: p.left,
        tenure: tenure_(p.joined, p.left), resigned: exit.date, same: hits.length > 1 };
    });
  });
  return { people: Object.keys(people).map(function (k) { return people[k]; }), done: done.reverse().slice(0, HISTORY_LIMIT), missing: missing };
}

/** Code ya naam ka sirf letters+numbers wala roop, taki space/dash ka farak na pade */
function key_(v) {
  return String(v === null || v === undefined ? '' : v).toUpperCase().replace(/[^A-Z0-9\u0900-\u097F]+/g, '');
}

/**
 * Exit form me bhare employee ko OLD EMPLOYEE DATA se milata hai.
 * Column W (label) me bilkul wahi text hota hai, isliye usi se milate hain.
 * Jin rows me column W khali hai, sirf unke liye code ya naam se dhoondhte hain. Naam se milane par Left Date resignation ke
 * aas-paas (60 din pehle se 180 din baad) honi chahiye, taki purana same naam na aa jaye.
 */
function matcher_(old) {
  const byLabel = {}, byCode = {}, byName = {};
  old.forEach(function (p) {
    const l = key_(p.label);
    if (l) {
      if (!has_(byLabel, l)) byLabel[l] = {};
      byLabel[l][key_(p.code)] = p;   // ek code do baar ho to neeche wali (nayi) row
      return;
    }
    byCode[key_(p.code)] = p;   // ek code do baar ho to neeche wali (nayi) row
    const n = key_(p.name);
    if (n) (byName[n] = byName[n] || []).push(p);
  });
  return function (exit) {
    const label = key_(exit.employee);
    if (has_(byLabel, label)) return Object.keys(byLabel[label]).map(function (c) { return byLabel[label][c]; });
    const words = exit.employee.split(/[^A-Za-z0-9\u0900-\u097F]+/).filter(Boolean);
    for (let size = 3; size > 0; size--) {
      for (let i = 0; i + size <= words.length; i++) {
        const k = key_(words.slice(i, i + size).join(''));
        if (/\d/.test(k) && k.length > 2 && has_(byCode, k)) return [byCode[k]];
      }
    }
    const day = Date.parse(exit.date);
    const tries = [exit.employee].concat(exit.employee.split(/[-\u2013|(),\/]/));
    for (let t = 0; t < tries.length; t++) {
      const k = key_(tries[t]);
      if (!k || !has_(byName, k)) continue;
      const seen = {};
      const hits = byName[k].filter(function (p) {
        const gap = (Date.parse(p.left) - day) / 864e5;
        return isNaN(gap) || (gap >= -60 && gap <= 180);
      }).filter(function (p) { return seen[key_(p.code)] ? false : (seen[key_(p.code)] = true); });
      if (hits.length) return hits;
    }
    return [];
  };
}

/** OLD EMPLOYEE DATA dobara padha jaye to matcher bhi naya banta hai */
function oldMatcher_() {
  const old = getOld_();
  if (!MEMO_.match || MEMO_.match.old !== old) MEMO_.match = { old: old, find: matcher_(old) };
  return MEMO_.match.find;
}

function getOld_() {
  return cacheGet_('OLDW') || refreshOld_();
}

/** OLD EMPLOYEE DATA ko ek hi baar me padhta hai. Usme kuch likhta nahi. */
function refreshOld_() {
  const sheet = findTab_(CONFIG.OLD_SPREADSHEET_ID || CONFIG.MASTER_SPREADSHEET_ID, CONFIG.OLD_TAB);
  const cols = {}, keys = Object.keys(CONFIG.OLD_COLUMNS);
  keys.forEach(function (k) { cols[k] = colNumber_(CONFIG.OLD_COLUMNS[k]); });
  const nums = keys.map(function (k) { return cols[k]; });
  const first = Math.min.apply(null, nums), width = Math.max.apply(null, nums) - first + 1, last = sheet.getLastRow();
  if (last < 2) return cachePut_('OLDW', []);
  const toIso = isoMaker_(sheet.getParent().getSpreadsheetTimeZone());
  return cachePut_('OLDW', sheet.getRange(2, first, last - 1, width).getValues().map(function (r) {
    const get = function (k) { return r[cols[k] - first]; };
    const text = function (k) { return String(get(k) === null ? '' : get(k)).trim(); };
    return { code: text('code'), name: text('name'), hq: text('hq'), rsm: text('rsm'), joined: toIso(get('joined')), left: toIso(get('left')), label: text('label') };
  }).filter(function (p) { return p.code && p.name; }));
}

/** Sheet ki date (ya 05/03/2024, 5-Mar-24 jaisa text) ko 2024-03-05 banata hai. Samajh na aaye to text waisa hi. */
function isoMaker_(tz) {
  const z = /([+-])(\d\d)(\d\d)/.exec(Utilities.formatDate(new Date(), tz, 'Z'));
  const shift = z ? (z[1] === '-' ? -1 : 1) * (+z[2] * 60 + +z[3]) * 60000 : 0;
  const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  return function (v) {
    if (v instanceof Date) return new Date(v.getTime() + shift + 3600e3).toISOString().slice(0, 10);
    v = String(v === null || v === undefined ? '' : v).trim();
    const m = /^(\d{1,2})[\s.\/-]+(\d{1,2}|[A-Za-z]{3,9})[\s.,\/-]+(\d{4}|\d{2})$/.exec(v);
    if (!m) return v;
    const mon = /\d/.test(m[2]) ? +m[2] : months.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    const iso = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + String(mon).padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return isNaN(Date.parse(iso)) ? v : iso;
  };
}

function tenure_(from, to) {
  if (!isRealDate_(from, 1950) || !isRealDate_(to, 1950) || from > to) return '';
  const a = from.split('-').map(Number), b = to.split('-').map(Number);
  let y = b[0] - a[0], m = b[1] - a[1], d = b[2] - a[2];
  if (d < 0) { m--; d += new Date(Date.UTC(b[0], b[1] - 1, 0)).getUTCDate(); if (d < 0) d = 0; }
  if (m < 0) { y--; m += 12; }
  const part = function (n, w) { return n ? n + ' ' + w + (n === 1 ? '' : 's') : ''; };
  return [part(y, 'year'), part(m, 'month'), part(d, 'day')].filter(Boolean).join(' ') || '0 days';
}

function getFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FILES_FOLDER');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { console.warn('Folder not found, making a new one: ' + e.message); }
  }
  const folder = DriveApp.createFolder(CONFIG.FILES_FOLDER);
  props.setProperty('FILES_FOLDER', folder.getId());
  return folder;
}

/** File chunte hi yahan aa jati hai, isliye Submit ke waqt intezaar nahi karna padta. */
function uploadFile(token, file) {
  const email = requireSession_(token);
  file = file || {};
  const ext = has_(FILE_TYPES, file.type) && FILE_TYPES[file.type];
  if (!ext) throw new Error('Only photos and PDF files can be attached.');
  const data = String(file.data || '');
  if (!data || data.length > MAX_FILE_BYTES * 4 / 3 + 10) throw new Error('File is too big. The limit is 8 MB.');
  const clean = function (v) { return String(v || '').replace(/[^\w .\u0900-\u097F-]+/g, ' ').trim().slice(0, 60); };
  const name = [clean(file.code), file.kind === 'noc' ? 'NOC' : 'Attachment', clean(String(file.name || '').replace(/\.\w+$/, ''))].filter(Boolean).join(' - ') + '.' + ext;
  const id = getFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(data), file.type, name)).getId();
  return { id: id, sign: hash_('file|' + email + '|' + id) };
}

/** [{n: 'Shawl', q: 2}] ko sheet ke liye "Shawl - 2" (ek line me ek) banata hai. Seedha text bhi chalta hai. */
function itemsText_(v, label) {
  if (!Array.isArray(v)) return String(v || '').trim().slice(0, 2000);
  return v.slice(0, 100).map(function (x) {
    const name = String(x && x.n || '').replace(/\s+/g, ' ').trim().slice(0, 100), qty = Number(x && x.q);
    if (!name || !(qty > 0 && qty < 1e7)) throw new Error('Please enter item name and quantity in ' + label + '.');
    return name + ' - ' + qty;
  }).join('\n');
}

function submitClearance(token, data) {
  const email = requireSession_(token);
  data = data || {};
  const values = data.values || {};
  const text = CLEAR_TEXT.map(function (f) { return itemsText_(values[f[0]], f[1]); });
  const yesNo = CLEAR_YESNO.map(function (f) {
    if (['Yes', 'No', 'NA'].indexOf(values[f[0]]) === -1) throw new Error('Please choose Yes, No or NA for ' + f[1] + '.');
    return values[f[0]];
  });
  const link = function (f) {
    if (!f || !f.id || hash_('file|' + email + '|' + f.id) !== f.sign) throw new Error('An attachment is not valid. Please attach it again.');
    return 'https://drive.google.com/file/d/' + f.id + '/view';
  };
  const noc = data.noc ? link(data.noc) : '';
  if (values.noc === 'Yes' && !noc) throw new Error('Please attach the NOC.');
  const files = (Array.isArray(data.files) ? data.files : []).slice(0, 10).map(link);

  let p = null;
  const isNew = once_(email, data.requestId, function () {
    // Details phone se nahi, hamesha sheet se li jati hain
    const state = clearState_(email), code = key_(data.code);
    p = state.people.filter(function (x) { return key_(x.code) === code; })[0];
    if (!p) throw new Error('Clearance for this employee code is already submitted, or the exit form is not filled.');
    const sheet = getClearanceSheet_(), tz = sheet.getParent().getSpreadsheetTimeZone();
    const day = function (v) { return isRealDate_(v, 1950) ? Utilities.parseDate(v, tz, 'yyyy-MM-dd') : safeText_(v); };
    sheet.appendRow([new Date(), email, safeText_(p.code), safeText_(p.name), safeText_(p.hq), safeText_(p.rsm), day(p.joined), day(p.left), p.tenure]
      .concat(text.map(safeText_), yesNo, [noc, files.join('\n')]));
  });
  if (!isNew) return { ok: true, mailFailed: false };
  pushAdmins_({ email: email, code: p.code });
  return {
    ok: true,
    mailFailed: !tellTeam_(email, 'Exit Clearance - ' + p.code + ' ' + p.name, [['Emp Code', p.code], ['Emp Name', p.name], ['Emp HQ', p.hq], ['RSM Name', p.rsm]]
      .concat(CLEAR_TEXT.map(function (f, i) { return [f[1], text[i]]; }), CLEAR_YESNO.map(function (f, i) { return [f[1], yesNo[i]]; }),
        [['NOC Attachment', noc], ['Other Attachments', files.join(' , ')]]))
  };
}

// ------------------------------- ADMIN -----------------------------------------
// Admin sab dekhta hai aur exit ko Approve/Reject karta hai. Team head (column S, U) sirf apni team dekhta hai.
// Neeche ke har function me pehle viewer_ ya isAdmin_ se jaanch hoti hai.

const ALERT_LIMIT = 100;

function adminEmails_() {
  return String(CONFIG.ADMIN_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(function (m) { return m.indexOf('@') > 0; });
}

function isAdmin_(email) {
  return adminEmails_().indexOf(cleanEmail_(email)) !== -1;
}

function isHead_(email) {
  return has_(getHeads_(), cleanEmail_(email));
}

function isLead_(email) {
  return !isAdmin_(email) && isHead_(email);
}

/** Kaun dekh raha hai: admin ko sab, team head ko sirf uski team. mine(x) = ye exit/clearance uske dekhne ki hai? */
function viewer_(token) {
  const email = requireSession_(token);
  if (isAdmin_(email)) return { email: email, lead: false, teams: getTeams_(), mine: function () { return true; }, show: function (x) { return x; } };
  if (!isHead_(email)) throw new Error('SESSION_EXPIRED');
  const scope = scope_(email);
  return {
    email: email, lead: true, teams: scope.teams, mine: scope.mine,
    // Head ko faisla "result" naam se jata hai, taki kisi bhi app me Approve/Reject button na dikhe
    show: function (x) {
      return x.status === undefined ? x : { email: x.email, at: x.at, date: x.date, employee: x.employee, division: x.division, reason: x.reason, result: x.status };
    }
  };
}

function labelCode_(label) {
  return key_(String(label).split('@')[0]);
}

function savedHeads_() {
  return MEMO_.saved || (MEMO_.saved = PropertiesService.getScriptProperties().getProperties());
}

/** Jin employee ki exit bhari gayi, unke head yaad rakhta hai (sheet me kuch nahi likhta) */
function rememberHeads_(labels) {
  const want = {}, found = {}, props = PropertiesService.getScriptProperties();
  labels.forEach(function (l) { want[l] = true; });
  getRows_().forEach(function (r) {
    if (r.employee && has_(want, r.employee)) found[r.employee] = (found[r.employee] || []).concat(r.heads);
  });
  const out = {};
  Object.keys(found).forEach(function (l) {
    const code = labelCode_(l);
    if (code && found[l].length) out['EH_' + code] = Array.from(new Set(found[l])).join(',');
  });
  if (Object.keys(out).length) props.setProperties(out);
  MEMO_.saved = null;
}

/** Ek team head ki rows: { login: {team, vacant} } aur uski entries pehchanne ka tareeka */
function scope_(head) {
  MEMO_.scope = MEMO_.scope || {};
  if (MEMO_.scope[head]) return MEMO_.scope[head];
  const teams = { '': { team: [], vacant: [], src: '', all: { team: 0, vacant: 0 } } }, labels = {}, codes = {}, fillers = {};
  getRows_().forEach(function (r) {
    const inTeam = r.heads.indexOf(head) !== -1, code = r.person ? key_(r.person.code) : '';
    if (r.employee) labels[r.employee] = inTeam || (has_(labels, r.employee) && labels[r.employee]);
    if (code) codes[code] = inTeam || (has_(codes, code) && codes[code]);
    if (!inTeam) return;
    r.logins.forEach(function (l) {
      fillers[l[0]] = true;
      if (!has_(teams, l[0])) teams[l[0]] = { team: [], vacant: [], src: l[1] };
    });
    if (!r.person) return;
    const kind = r.vacant ? 'vacant' : 'team';
    teams[''].all[kind]++;
    if (!r.logins.length) teams[''][kind].push(r.person);
    r.logins.forEach(function (l) { teams[l[0]][kind].push(r.person); });
  });
  return MEMO_.scope[head] = {
    teams: teams,
    mine: function (x) {
      const exit = x.employee !== undefined, map = exit ? labels : codes, k = exit ? String(x.employee).trim() : key_(x.code);
      if (has_(map, k)) return map[k];
      // Exit ke baad employee sheet se hat jata hai: tab wo head jo exit bharte waqt the.
      // Bahut purani entry me wo bhi na ho to jis login ne bhara, uski team
      const then = savedHeads_()['EH_' + (exit ? labelCode_(k) : k)];
      return then ? then.split(',').indexOf(head) !== -1 : has_(fillers, x.email);
    }
  };
}

/** Sabhi login ki ginti aur taaza notifications. */
function adminHome(token) {
  const v = viewer_(token), email = v.email, teams = v.teams;
  const exits = exitRows_().filter(v.mine), cleared = clearRows_().items.filter(v.mine);
  const seenMails = {}, count = {};
  Object.keys(teams).forEach(function (m) { if (m) seenMails[m] = true; });
  // Jiski email sheet se hat gayi par usne form bhare the, wo bhi dikhe
  exits.concat(cleared).forEach(function (x) { if (x.email) { seenMails[x.email] = true; count[x.email] = true; } });

  let clearanceError = '';
  const waiting = {};
  const logins = Object.keys(seenMails).map(function (m) {
    const t = has_(teams, m) ? teams[m] : { team: [], vacant: [] }, out = { email: m, src: t.src || '', head: topHead_(t.team), team: t.team.length, vacant: t.vacant.length, exits: 0, wait: 0, done: 0, missing: 0 };
    if (!has_(count, m)) return out;
    out.exits = historyFor_(m).filter(v.mine).length;
    try {
      const c = clearState_(m, v.mine);
      out.wait = c.people.length; out.done = c.done.length; out.missing = c.missing.length;
      c.people.forEach(function (p) { waiting[key_(p.code)] = true; });
    } catch (e) { clearanceError = e.message; }
    return out;
  });
  const none = teams[''];
  return {
    admin: true, lead: v.lead, listed: has_(getIndex_(), email), logins: logins, clearanceError: clearanceError,
    none: { team: none.team.length, vacant: none.vacant.length },
    total: { team: none.all.team, vacant: none.all.vacant, exits: exits.length, done: cleared.length, wait: Object.keys(waiting).length },
    alerts: alerts_(0, v), seen: seenTill_(v)
  };
}

/** Admin ka faisla usi exit ki row me column G me likhta hai. Baad me badla bhi ja sakta hai. */
function adminDecide(token, exit, status) {
  if (!isAdmin_(requireSession_(token))) throw new Error('Only the admin can approve or reject.');
  exit = exit || {};
  if (status !== 'Approved' && status !== 'Rejected') throw new Error('Please choose Approve or Reject.');
  return withLock_(function () {
    // Row number par bharosa nahi: sheet sort ho ya row hate, tab bhi sahi exit mile
    MEMO_.exits = null; MEMO_.history = {};
    const hits = [];
    exitRows_().forEach(function (x, i) {
      if (x.at === exit.at && x.email === exit.email && x.employee === exit.employee && x.date === exit.date) hits.push(i);
    });
    if (!hits.length) throw new Error('This exit is not in the sheet now. Close and open the app again.');
    if (hits.length > 1) throw new Error('This exit is in the sheet more than once. Remove the duplicate row first.');
    const sheet = getResponseSheet_();
    statusHeading_(sheet);
    const cell = sheet.getRange(hits[0] + 2, STATUS_COLUMN), old = String(cell.getValue()).trim();
    if (old && !status_(old)) throw new Error('Column G of this row already has other text: ' + old.slice(0, 40));
    cell.setValue(status);
    SpreadsheetApp.flush();
    return { status: status };
  });
}

function status_(v) {
  const t = String(v === undefined ? '' : v).trim().toLowerCase();
  return t === 'approved' ? 'Approved' : t === 'rejected' ? 'Rejected' : '';
}

/** Column G ka heading khali ho to "Status" likhta hai */
function statusHeading_(sheet) {
  if (sheet.getMaxColumns() < STATUS_COLUMN) sheet.insertColumnsAfter(sheet.getMaxColumns(), STATUS_COLUMN - sheet.getMaxColumns());
  const head = sheet.getRange(1, STATUS_COLUMN);
  if (!String(head.getValue()).trim()) head.setValue('Status').setFontWeight('bold').setBackground('#4caf50').setFontColor('#ffffff');
}

/** Team me sabse zyada baar aaya reporting head: search me kaam aata hai */
function topHead_(team) {
  const n = {};
  let best = '';
  team.forEach(function (p) {
    if (!p.head) return;
    n[p.head] = (has_(n, p.head) ? n[p.head] : 0) + 1;
    if (!best || n[p.head] > n[best]) best = p.head;
  });
  return best;
}

/** Ek login ka poora data. target khali '' = wo employee jo kisi login me nahi hain. */
function adminLogin(token, target) {
  const v = viewer_(token);
  target = cleanEmail_(target);
  const t = has_(v.teams, target) ? v.teams[target] : { team: [], vacant: [] };
  const out = { email: target, src: t.src || '', team: t.team, vacant: t.vacant, history: [], clearance: { people: [], done: [], missing: [] } };
  if (!target) return out;
  out.history = historyFor_(target).filter(v.mine).map(v.show);
  try { out.clearance = clearanceFor_(target, v.mine); } catch (e) { out.clearanceError = e.message; }
  return out;
}

/** Nayi exit aur clearance, sabse nayi upar. after = is samay ke baad ki hi. */
function alerts_(after, v) {
  const pick = function (list, type) {
    return list.filter(v.mine).slice(-ALERT_LIMIT).filter(function (x) { return x.at > after; }).map(function (x) { return { type: type, at: x.at, item: v.show(x) }; });
  };
  return pick(exitRows_(), 'exit').concat(pick(clearRows_().items, 'clearance'))
    .sort(function (a, b) { return b.at - a.at; }).slice(0, ALERT_LIMIT);
}

/** Admin ne kahan tak dekh liya. Pehli baar login par purani entries "nayi" nahi ginti. */
function seenTill_(v) {
  const email = v.email, user = getUser_(email);
  if (user.seen) return user.seen;
  const newest = alerts_(0, v)[0], seen = newest ? newest.at : 1;
  withLock_(function () {
    const u = getUser_(email);
    if (!u.seen) { u.seen = seen; saveUser_(email, u); }
  });
  return seen;
}

/** App har minute, aur phone peeche se, yahi poochta hai ki kuch naya aaya kya. */
function adminAlerts(token, after) {
  const v = viewer_(token);
  return { items: alerts_(Number(after) || 0, v), seen: seenTill_(v) };
}

function adminSeen(token, at) {
  const email = viewer_(token).email;
  at = Math.min(Number(at) || 0, Date.now());
  withLock_(function () {
    const u = getUser_(email);
    if (at > (u.seen || 0)) { u.seen = at; saveUser_(email, u); }
  });
}

// ------------------------------- IPHONE NOTIFICATION ---------------------------
// Nayi exit/clearance save hote hi admin aur us team ke head ke iPhone ko ishaara (Web Push) jata hai, app band ho tab bhi.
// Ishaare me koi data nahi hota. Naam wagairah phone apne login se khud poochta hai. Ye muft hai.

const PUSH_HOST = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com)\//;
const PUSH_LIMIT = 60;           // kul kitne admin aur head phone

/** Jaanch ke liye haath se Run karein: sabhi jude hue admin phone par notification jana chahiye. */
function testNotification() {
  const n = pushList_().length;
  if (!n) return console.warn('Koi admin phone juda nahi hai. iPhone me admin login karke "Turn on" dabayein.');
  console.log('Jude hue phone: ' + n + ' | Jawab (201 = sahi): ' + sendPush_().join(', '));
}

function pushKey(token) {
  viewer_(token);
  return vapid_().pub;
}

function pushOn(token, endpoint) {
  const email = viewer_(token).email;
  endpoint = String(endpoint || '');
  if (endpoint.length > 600 || !PUSH_HOST.test(endpoint)) throw new Error('Notifications are not supported on this phone.');
  const ses = hash_('ses|' + token);
  withLock_(function () {
    const list = pushList_().filter(function (x) { return x.url !== endpoint && x.ses !== ses; });
    savePush_(list.concat({ url: endpoint, ses: ses, email: email }).slice(-PUSH_LIMIT));
  });
  return true;
}

function pushList_() {
  const props = PropertiesService.getScriptProperties(), list = [];
  for (let i = 0; i < PUSH_LIMIT; i++) {
    const v = props.getProperty('PUSH_' + i);
    if (!v) break;
    list.push(JSON.parse(v));
  }
  return list;
}

function savePush_(list) {
  const props = PropertiesService.getScriptProperties();
  list.forEach(function (x, i) { props.setProperty('PUSH_' + i, JSON.stringify(x)); });
  for (let i = list.length; i < PUSH_LIMIT && props.getProperty('PUSH_' + i); i++) props.deleteProperty('PUSH_' + i);
}

/** Notification fail ho to bhi entry par koi asar nahi */
function pushAdmins_(entry) {
  try { sendPush_(entry); } catch (e) { console.error('Notification failed: ' + e.message); }
}

/** entry = nayi exit/clearance. Head ko tabhi jata hai jab wo uski team ki ho. Bina entry = sabko (jaanch) */
function sendPush_(entry) {
  const gone = {}, list = pushList_().filter(function (x) {
    // Logout, naya password ya admin/head hatne ke baad us phone par kuch nahi jata
    const admin = isAdmin_(x.email), user = (admin || isHead_(x.email)) && getUser_(x.email);
    const ok = user && (user.sessions || []).indexOf(x.ses) !== -1;
    if (!ok) gone[x.url] = true;
    return ok && (admin || !entry || scope_(x.email).mine(entry));
  });
  const codes = !list.length ? [] : UrlFetchApp.fetchAll(list.map(function (x) {
    return {
      url: x.url, method: 'post', payload: '', muteHttpExceptions: true,
      headers: { TTL: '86400', Urgency: 'high', Authorization: 'vapid t=' + pushToken_(/^https:\/\/[^\/]+/.exec(x.url)[0], x.email) + ', k=' + vapid_().pub }
    };
  })).map(function (r, i) {
    const code = r.getResponseCode();
    if (code === 404 || code === 410) gone[list[i].url] = true;   // app phone se hata di gayi
    else if (code >= 300) console.error('Notification ' + code + ': ' + r.getContentText().slice(0, 200));
    return code;
  });
  if (Object.keys(gone).length) withLock_(function () { savePush_(pushList_().filter(function (x) { return !gone[x.url]; })); });
  return codes;
}

/** Push server ko pehchaan (VAPID, ES256). 5 ghante cache me rehti hai. */
function pushToken_(origin, email) {
  const cache = CacheService.getScriptCache(), key = 'VAPID_' + origin;
  const old = cache.get(key);
  if (old) return old;
  const part = function (o) { return b64url_(Utilities.newBlob(JSON.stringify(o)).getBytes()); };
  const text = part({ typ: 'JWT', alg: 'ES256' }) + '.' +
    part({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:' + (adminEmails_()[0] || email) });
  const jwt = text + '.' + sign_(text, vapid_().key);
  cache.put(key, jwt, 5 * 3600);
  return jwt;
}

function vapid_() {
  if (MEMO_.vapid) return MEMO_.vapid;
  const props = PropertiesService.getScriptProperties();
  const key = number_(Utilities.computeHmacSha256Signature('vapid-key', getSecret_())) % (EC.n - N1_) + N1_;
  let pub = props.getProperty('VAPID_PUB');
  if (!pub) {
    const q = ecTimes_(key);
    pub = b64url_([4].concat(bytes32_(q[0]), bytes32_(q[1])));
    props.setProperty('VAPID_PUB', pub);
  }
  return MEMO_.vapid = { key: key, pub: pub };
}

// Apps Script me ES256 sign ka function nahi hai, isliye P-256 ka hisaab yahan hai
// Apps Script ka editor 1n jaisa likha number nahi samajhta, isliye BigInt() se
const N0_ = BigInt(0), N1_ = BigInt(1), N2_ = BigInt(2), N3_ = BigInt(3);
const EC = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  g: [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
    BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')]
};

function mod_(a, m) { const r = a % m; return r < N0_ ? r + m : r; }

function inverse_(a, m) {
  let r0 = m, r1 = mod_(a, m), t0 = N0_, t1 = N1_;
  while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [t0, t1] = [t1, t0 - q * t1]; }
  return mod_(t0, m);
}

/** k x G */
function ecTimes_(k) {
  const p = EC.p;
  const add = function (a, b) {
    if (!a) return b;
    if (!b) return a;
    let s;
    if (a[0] === b[0]) {
      if (mod_(a[1] + b[1], p) === N0_) return null;
      s = (N3_ * a[0] * a[0] - N3_) * inverse_(N2_ * a[1], p);
    } else s = (b[1] - a[1]) * inverse_(b[0] - a[0], p);
    s = mod_(s, p);
    const x = mod_(s * s - a[0] - b[0], p);
    return [x, mod_(s * (a[0] - x) - a[1], p)];
  };
  let out = null, step = EC.g;
  for (; k > N0_; k >>= N1_) { if (k & N1_) out = add(out, step); step = add(step, step); }
  return out;
}

function sign_(text, key) {
  const n = EC.n, z = number_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text));
  for (let i = 0; ; i++) {
    const k = number_(Utilities.computeHmacSha256Signature('vapid-k|' + i + '|' + text, getSecret_())) % (n - N1_) + N1_;
    const r = ecTimes_(k)[0] % n, s = mod_(inverse_(k, n) * (z + r * key), n);
    if (r && s) return b64url_(bytes32_(r).concat(bytes32_(s)));
  }
}

function number_(bytes) {
  return BigInt('0x' + bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''));
}

function bytes32_(v) {
  return v.toString(16).padStart(64, '0').match(/../g).map(function (h) { return parseInt(h, 16); });
}

function b64url_(bytes) {
  // Apps Script ke bytes -128 se 127 hote hain
  return Utilities.base64EncodeWebSafe(bytes.map(function (b) { return b > 127 ? b - 256 : b; })).replace(/=+$/, '');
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
      name: 'EMS',
      subject: 'Your OTP for EMS (Employee Management System)',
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
  MEMO_.history = MEMO_.history || {};
  return MEMO_.history[email] || (MEMO_.history[email] = readHistory_(email));
}

function readHistory_(email) {
  return exitRows_().filter(function (x) { return x.email === email; }).slice(-HISTORY_LIMIT).reverse();
}

/** Exit tab ki saari rows, ek request me ek hi baar padhi jati hain. */
function exitRows_() {
  if (MEMO_.exits) return MEMO_.exits;
  const sheet = getResponseSheet_(), last = sheet.getLastRow();
  if (last < 2) return MEMO_.exits = [];
  const toIso = isoMaker_(sheet.getParent().getSpreadsheetTimeZone());
  return MEMO_.exits = sheet.getRange(2, 1, last - 1, Math.min(STATUS_COLUMN, sheet.getMaxColumns())).getValues().map(function (r) {
    return {
      email: cleanEmail_(r[1]), at: r[0] instanceof Date ? r[0].getTime() : 0, date: toIso(r[2]),
      employee: String(r[3]), division: String(r[4]), reason: String(r[5]), status: status_(r[STATUS_COLUMN - 1])
    };
  });
}

function cleanEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function requireListedEmail_(email) {
  email = cleanEmail_(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email ID.');
  if (isAdmin_(email)) return email;   // admin ki email sheet me hona zaroori nahi
  // List me na mile to ek baar seedha sheet se dekho (abhi abhi jodi gayi email ke liye)
  if (!has_(getIndex_(), email) && !isHead_(email) && !has_(refreshIndex_(), email) && !isHead_(email)) throw new Error('This email ID is not registered. Please contact HR.');
  return email;
}

function employeesFor_(email) {
  const index = getIndex_();
  return has_(index, email) ? index[email] : [];
}

function has_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** Badi list ko chhota (zip) karke cache me rakhta/nikalta hai */
function cachePut_(name, obj) {
  const text = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(obj))).getBytes());
  const values = {};
  let n = 0;
  for (let i = 0; i < text.length; i += 90000) values[name + '_' + n++] = text.slice(i, i + 90000);
  values[name + '_N'] = String(n);
  CacheService.getScriptCache().putAll(values, (REFRESH_MINUTES * 2 + 5) * 60);
  return MEMO_[name] = obj;
}

function cacheGet_(name) {
  if (MEMO_[name]) return MEMO_[name];   // ek request me ek hi baar padho
  const cache = CacheService.getScriptCache();
  const keys = [];
  for (let i = 0, n = Number(cache.get(name + '_N') || 0); i < n; i++) keys.push(name + '_' + i);
  if (!keys.length) return null;
  const got = cache.getAll(keys);
  if (!keys.every(function (k) { return got[k]; })) return null;
  try {
    const bytes = Utilities.base64Decode(keys.map(function (k) { return got[k]; }).join(''));
    return MEMO_[name] = JSON.parse(Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString());
  } catch (e) {
    console.warn('Cache reload: ' + e.message);
    return null;
  }
}

/** { email: [employees] } - cache se, warna sheet se */
function getIndex_() {
  return cacheGet_('IDX2') || refreshIndex_();
}

/** Master sheet ko ek hi baar me padh kar list cache me rakhta hai. Sheet me kuch likhta nahi. */
function refreshIndex_() {
  const rows = readMaster_(), index = {}, teams = {}, heads = {}, saved = [];
  const add = function (m, r, src) {
    if (!has_(index, m)) { index[m] = []; teams[m] = { team: [], vacant: [], src: src }; }
    if (r.employee) index[m].push(r.employee);
    if (r.person) teams[m][r.vacant ? 'vacant' : 'team'].push(r.person);
  };
  // Pehle column O. Jo email O me kahin nahi hai, sirf wahi column Q se chalti hai.
  const inO = {};
  rows.forEach(function (r) { r.emails.forEach(function (m) { inO[m] = true; add(m, r, CONFIG.EMAIL_COLUMN); }); });
  // '' = wo rows jo kisi ke bhi login me nahi aati. Sirf admin ko dikhti hain.
  const none = { team: [], vacant: [], src: '', all: { team: 0, vacant: 0 } };
  rows.forEach(function (r) {
    const second = r.emails2.filter(function (m) { return !has_(inO, m); });
    second.forEach(function (m) { add(m, r, CONFIG.EMAIL_COLUMN_2); });
    r.heads.forEach(function (m) { heads[m] = true; });
    if (r.person || r.employee) {
      const from = function (src) { return function (m) { return [m, src]; }; };
      saved.push({ employee: r.employee, person: r.person, vacant: r.vacant, heads: r.heads,
        logins: r.emails.map(from(CONFIG.EMAIL_COLUMN)).concat(second.map(from(CONFIG.EMAIL_COLUMN_2))) });
    }
    if (!r.person) return;
    const kind = r.vacant ? 'vacant' : 'team';
    none.all[kind]++;
    if (!r.emails.length && !second.length) none[kind].push(r.person);
  });
  teams[''] = none;
  Object.keys(index).forEach(function (m) {
    index[m] = Array.from(new Set(index[m])).sort(function (a, b) { return a.localeCompare(b); });
  });
  MEMO_.scope = {};
  cachePut_('TEAM2', teams);
  cachePut_('ROWS1', saved);
  cachePut_('HEADS1', heads);
  return cachePut_('IDX2', index);
}

/** { email: {team, vacant, src} } - src = email kis column se mili */
function getTeams_() {
  const teams = cacheGet_('TEAM2');
  if (teams) return teams;
  refreshIndex_();
  return MEMO_.TEAM2;
}

/** Team head ki emails (HEAD_COLUMNS se) */
function getHeads_() {
  const heads = cacheGet_('HEADS1');
  if (heads) return heads;
  refreshIndex_();
  return MEMO_.HEADS1;
}

/** Master ki har row: kis login me hai aur kis head ke neeche */
function getRows_() {
  const rows = cacheGet_('ROWS1');
  if (rows) return rows;
  refreshIndex_();
  return MEMO_.ROWS1;
}

/** Is email ki team aur khali jagah */
function teamFor_(email) {
  const teams = getTeams_();
  return email && has_(teams, email) ? teams[email] : { team: [], vacant: [] };
}

/** Sirf padhta hai. */
function readMaster_() {
  const sheet = findTab_(CONFIG.MASTER_SPREADSHEET_ID, CONFIG.MASTER_TAB);
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const cols = { employee: colNumber_(CONFIG.EMPLOYEE_COLUMN), emails: colNumber_(CONFIG.EMAIL_COLUMN) };
  if (CONFIG.EMAIL_COLUMN_2) cols.emails2 = colNumber_(CONFIG.EMAIL_COLUMN_2);
  CONFIG.HEAD_COLUMNS.forEach(function (c, i) { cols['head' + i] = colNumber_(c); });
  const fields = Object.keys(CONFIG.TEAM_COLUMNS);
  fields.forEach(function (f) { cols['t_' + f] = colNumber_(CONFIG.TEAM_COLUMNS[f]); });
  const nums = Object.keys(cols).map(function (k) { return cols[k]; });
  const first = Math.min.apply(null, nums), width = Math.min(Math.max.apply(null, nums), sheet.getMaxColumns()) - first + 1;
  const isVacant = function (v) { return /^vacan(t|cy)$/i.test(v); };
  return sheet.getRange(2, first, last - 1, width).getDisplayValues().map(function (row) {
    const get = function (k) { return String(row[cols[k] - first] || '').trim(); };
    const mails = function (k) {
      return Array.from(new Set(get(k).toLowerCase().split(/[\s,;]+/).filter(function (m) { return m.indexOf('@') > 0; })));
    };
    const vacant = isVacant(get('t_code')) || isVacant(get('t_name'));
    const person = {};
    fields.forEach(function (f) {
      const v = get('t_' + f);
      person[f] = isVacant(v) ? '' : v;
    });
    // Khali jagah me division bhi "Vacant" hota hai, isliye POSITION ke aakhri hisse se lete hain
    if (!person.division) person.division = (/-\s*([A-Za-z]+)\s*$/.exec(person.position) || ['', ''])[1].toUpperCase();
    return {
      employee: isVacant(get('employee')) ? '' : get('employee'),
      emails: mails('emails'),
      emails2: mails('emails2'),
      heads: Array.from(new Set([].concat.apply([], CONFIG.HEAD_COLUMNS.map(function (c, i) { return mails('head' + i); })))),
      vacant: vacant,
      person: vacant || person.code || person.name ? person : null
    };
  });
}

function colNumber_(letters) {
  return letters.toUpperCase().split('').reduce(function (n, c) { return n * 26 + c.charCodeAt(0) - 64; }, 0);
}

function open_(id) {
  MEMO_.books = MEMO_.books || {};
  return MEMO_.books[id] || (MEMO_.books[id] = SpreadsheetApp.openById(id));
}

function findTab_(id, name) {
  const ss = open_(id), want = name.trim().toLowerCase();
  const sheet = ss.getSheetByName(name) ||
    ss.getSheets().filter(function (s) { return s.getName().trim().toLowerCase() === want; })[0];
  if (!sheet) throw new Error('Tab "' + name + '" not found in the sheet.');
  return sheet;
}

function getResponseSheet_() {
  return ownSheet_(CONFIG.RESPONSE_TAB, RESPONSE_HEADERS, 'RESPONSE_SHEET', { A: 'dd/mm/yyyy hh:mm:ss', C: 'dd/mm/yyyy' });
}

function getClearanceSheet_() {
  return ownSheet_(CONFIG.CLEARANCE_TAB, CLEAR_HEADERS, 'CLEARANCE_SHEET', { A: 'dd/mm/yyyy hh:mm:ss', C: '@', G: 'dd/mm/yyyy', H: 'dd/mm/yyyy' });
}

/**
 * Sirf hamara apna tab lautata hai. Tab na ho to sabse aakhir me naya banata hai.
 * Isi naam ka koi aur tab pehle se ho to use chhuta nahi, error deta hai.
 */
function ownSheet_(tab, headers, propName, formats) {
  const props = PropertiesService.getScriptProperties();
  const ssId = CONFIG.RESPONSE_SPREADSHEET_ID || CONFIG.MASTER_SPREADSHEET_ID;
  const ss = open_(ssId);
  let sheet = ss.getSheetByName(tab);
  if (sheet) {
    const mine = ssId + '|' + sheet.getSheetId();
    if (props.getProperty(propName) === mine) return sheet;
    const head = sheet.getRange(1, 1, 1, headers.length).getDisplayValues()[0];
    if (head.join('|') !== headers.join('|')) {
      throw new Error('Tab "' + tab + '" already has other data. Please set a different tab name.');
    }
    props.setProperty(propName, mine);
    return sheet;
  }
  sheet = ss.insertSheet(tab, ss.getSheets().length);
  if (sheet.getMaxColumns() < headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  sheet.appendRow(headers);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#4caf50').setFontColor('#ffffff');
  Object.keys(formats).forEach(function (c) { sheet.getRange(c + '2:' + c).setNumberFormat(formats[c]); });
  sheet.setFrozenRows(1);
  props.setProperty(propName, ssId + '|' + sheet.getSheetId());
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

function isRealDate_(s, minYear) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return +m[1] >= (minYear || 2000) && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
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

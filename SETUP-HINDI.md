# EMS (Employee Management System): setup

## 1. Google Apps Script (pehle ye karein)
1. Apni script me `google-apps-script/Code.gs` aur `google-apps-script/Index.html` ka naya code paste karein, save karein.
   `TEAM_EMAILS` me pehle kuch bhara tha to dobara bharein.
2. Upar function list me **setup** chunkar **Run** karein aur permission **Allow** karein (Drive ki permission NOC file ke liye hai).
   Log me **Setup OK** aur `OLD EMPLOYEE DATA` ke employees ki ginti dikhni chahiye. Ye kiye bina Deploy na karein.
3. **Deploy > Manage deployments > Edit > New version > Deploy**. "New deployment" na karein, usse link badal jata hai.

## 2. GitHub (auto-update ke liye, ek baar)
1. Naya **Public** repository banayein. Trip Tracker wale repo me na daalein.
2. **Settings > Secrets and variables > Actions** me `SIGNING-SECRETS.txt` ke teeno secrets jodein:
   `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `SHEET_API_URL`.
   Ye Trip Tracker wale secrets se alag hain.
3. Is folder ke andar ki saari files upload karein, `.github` folder bhi. **Commit** karein.
4. **Actions** me hara tick aane par **Releases** me `EMS.apk` milegi. Staff ko yahi APK dein.

`SIGNING-SECRETS.txt` repo me kabhi upload na karein. Uska backup rakhein, uske bina update install nahi hoga.

## 3. Aage badlav karna ho
- **Screen:** `google-apps-script/Index.html` badal kar Commit karein. Phone app isi se banti hai.
  Browser wale link par bhi chahiye to wahi code Apps Script me paste karke New version karein.
- **Server:** `Code.gs` Apps Script me badlein aur New version karein. Nayi APK nahi chahiye.
- Commit ke baad sabke phone me app kholne par "Update available" aata hai.

## 4. Clearance form
- Employee code sirf unke aate hain jinka Exit form usi login se bhara gaya hai.
- Details `OLD EMPLOYEE DATA` se aati hain. Column badle to `Code.gs` me `OLD_COLUMNS` badlein.
- Data **Exit Clearance Responses** tab me, aur files Drive ke folder **Employee Exit Attachments** me jaati hain.
  Files private rehti hain. Jise dekhni hon use wo folder share karein.

## 5. Admin login
1. `Code.gs` me upar `CONFIG` ke andar `ADMIN_EMAILS: ''` me admin ki email likhein, jaise `ADMIN_EMAILS: 'hr@company.com'`.
   Kai admin ho to comma se: `'hr@company.com,director@company.com'`. Ye email sheet me daalne ki zaroorat nahi.
2. **setup** Run karein. Log me `Admin login: ...` dikhna chahiye. Phir **Manage deployments > Edit > New version > Deploy**.
3. App ya link me usi email se login karein. Pehli baar OTP aayega, phir 4 digit ka password banega.

- **Logins:** har login ke employees ki ginti. Naam par tap karne se uske Employees, Vacant, Exits aur Clearance.
- **Notifications:** kisi bhi login se bhari nayi exit ya clearance. App khuli ho to 1 minute me, phone band ho to
  notification lagbhag 15 minute me (Android battery bachane ke liye kabhi der bhi karta hai).
  Phone notification sirf nayi APK me aati hai. Browser me sirf page khula hone par dikhega.
- Mail bhi chahiye to `ADMIN_MAIL: true` karein.
- Admin sirf dekh sakta hai. Kisi aur ke login se form nahi bhar sakta.
- Admin hatana ho to `ADMIN_EMAILS` se email hata kar New version karein.

## 6. Column O aur Q
- Email pehle column O me dekhi jati hai. O me kahin bhi mile to data sirf O ke hisab se aata hai.
- O me kahin na mile aur Q me ho to data Q ke hisab se aata hai.
- Column badalna ho to `EMAIL_COLUMN` aur `EMAIL_COLUMN_2` badlein.

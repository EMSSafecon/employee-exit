# Employee Exit: setup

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
4. **Actions** me hara tick aane par **Releases** me `EmployeeExit.apk` milegi. Staff ko yahi APK dein.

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

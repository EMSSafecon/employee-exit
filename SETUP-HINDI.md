# Employee Exit: setup

## 1. Google Apps Script (pehle ye karein)
1. Apni script me `google-apps-script/Code.gs` aur `google-apps-script/Index.html` ka naya code paste karein, save karein.
   `TEAM_EMAILS` me pehle kuch bhara tha to dobara bharein.
2. **Deploy > Manage deployments > Edit > New version > Deploy**. "New deployment" na karein, usse link badal jata hai.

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

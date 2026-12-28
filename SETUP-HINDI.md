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

## 7. iPhone app
iPhone me APK install nahi hoti. iPhone par EMS ek link se install hoti hai aur Home Screen par app ki tarah chalti hai.
Mac, App Store ya Apple ki fees ki zaroorat nahi. GitHub Pages (Public repo), Apps Script aur notification sab muft hain.

**Pehle server (admin notification ke liye):**
1. Purane `Code.gs` se `ADMIN_EMAILS`, `TEAM_EMAILS` aur jo bhi setting aapne badli ho, wo note kar lein.
2. Naya `Code.gs` paste karein aur wahi settings dobara bharein. `ADMIN_EMAILS` khali na rahe.
3. **setup** Run karein aur nayi permission **Allow** karein (notification bhejne ke liye). Iske bina Deploy na karein.
4. **Deploy > Manage deployments > Edit > New version > Deploy**.

**Phir GitHub (isi kram me):**
1. GitHub repo me **Settings > Pages** kholein. **Source** me **GitHub Actions** chunein.
2. Is ZIP se `ios` folder aur `.github/workflows/iphone.yml` repo me upload karke **Commit** karein.
   `.github` folder na dikhe to GitHub par **Add file > Create new file** karein, naam me `.github/workflows/iphone.yml` likhein
   aur file ka content paste karein.
3. **Actions > Build iPhone app** me hara tick aane par use kholein. Wahan `https://<username>.github.io/<repo>/` jaisa link milega.
   Laal nishan aaye to pehle step 1 dekhein, phir **Re-run all jobs** karein.

`SHEET_API_URL` secret wahi hai jo APK ke liye pehle se laga hai.

**Staff ke iPhone par:**
1. Link **Safari** me kholein.
2. **Share** dabayein (na dikhe to pehle **•••**), phir **Add to Home Screen**, phir **Add**.
   **Open as Web App** dikhe to use ON rakhein.
3. Home Screen se **EMS** kholein aur wahin login karein.

**Android se farak:**
- Update: `Index.html` badal kar Commit karne par iPhone me bhi "Update available" aata hai.
- Notification iPhone par turant aata hai, Android par pehle ki tarah lagbhag 15 minute me.
- Home Screen se icon hatane par us phone ki login aur upload na hui entries mit jati hain.

**Admin ka iPhone notification:**
1. iPhone me iOS 16.4 ya naya hona chahiye, aur EMS Home Screen se khuli honi chahiye (Safari me nahi).
2. Admin email se login karein. Upar **Turn on** dabayein, phir **Allow**.
3. Jaanch: Apps Script me **testNotification** Run karein. iPhone par notification aana chahiye aur log me **201** dikhna chahiye.
   Is jaanch me "New entry in EMS" likha aa sakta hai. Asli entry par employee ka naam aata hai.
4. Galti se Don't Allow daba diya ho to iPhone ki **Settings > Notifications > EMS** me ON karein.
Logout karne par us phone par notification band ho jata hai.

## 8. Exit Approve / Reject (admin)
- Admin login me **Notifications** ya **Logins > koi login > Exits** me exit par tap karein. Neeche **Approve** aur **Reject** hain.
- Faisla `Exit Form Responses` tab ke **column G (Status)** me usi exit ki row me jata hai. Baad me badla bhi ja sakta hai.
- Column G me sirf Approved / Rejected rakhein. Kuch aur likha ho to app use mitati nahi, error dikhati hai.
- Exit bharne wale ko status app me nahi dikhta.

## 9. Team head login (column S aur U)
- `Resources Exc SD` ke column **S** ya **U** me jiski email ID hai, wo usi email se login kare. Pehli baar OTP se password banega.
- Use admin jaisi screen milti hai, par sirf un employees ki jinke saamne S ya U me uski email hai: login ke hisab se employees, vacant, exits aur clearance.
- Uski team ki nayi exit/clearance par use bhi notification aata hai. Status dikhta hai, par Approve/Reject sirf admin kar sakta hai.
- Jo O/Q me bhi hai, wo **Account > Open my own team and forms** se apni purani screen par ja sakta hai. App agli baar wahi screen kholti hai.
- S/U me naam nahi, email ID honi chahiye. Ek se zyada email comma se. Column badalne hon to `Code.gs` me `HEAD_COLUMNS` badlein.
- Employee sheet se hat jaye tab bhi uski exit usi head ko dikhti hai jo exit bharte waqt tha. Is version se pehle hat chuke
  employees ki purani exit us login ke sabhi heads ko dikhti hai.

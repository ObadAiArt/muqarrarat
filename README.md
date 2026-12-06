# متابعة المقررات المنزلية · جيل الأمل

يُسجّل ولي الأمر صفحات القراءة والحلقات من الجوال، ويراجع المشرف سجل التقدّم المؤرّخ ويدير الطلاب والمقررات والفصول. واجهة الموقع عربية واتجاهها من اليمين إلى اليسار.

## النشر لأول مرة

1. من حساب المعهد، أنشئ ملفًا فارغًا في **Google Sheets** وأبقِ مشاركته مقيّدة. من القائمة اختر **الإضافات ← Apps Script**.
2. استبدل محتوى ملف السكربت بمحتوى [Code.gs](apps-script/Code.gs). إذا أردت تطبيق ملف الإعدادات المرفق، أظهر `appsscript.json` من إعدادات المشروع والصق فيه محتوى [ملف الإعدادات](apps-script/appsscript.json).
3. في دالة `setup()` أدخل كلمة مرور مؤقتة فريدة من 12 حرفًا على الأقل داخل قيمة `initialPassword`. احفظ، واختر `setup` من قائمة الدوال، واضغط **تشغيل**. وافق بحساب مالك الجدول على صلاحيات Google. تُنشئ الدالة التبويبات وتحفظ بصمة كلمة المرور والمفاتيح. بعد نجاح التشغيل أفرغ قيمة `initialPassword` واحفظ السكربت قبل نشره.
4. اختر **نشر ← عملية نشر جديدة ← تطبيق ويب**. اختر التنفيذ بحسابك، واجعل الوصول **لأي شخص** بما في ذلك الزائر غير المسجّل. انسخ رابط تطبيق الويب المنتهي بـ `/exec`. افتحه في نافذة خاصة للتأكد من ظهور JSON بحالة `ready`. عند تعديل السكربت لاحقًا، انشر إصدارًا جديدًا ضمن عملية النشر نفسها للإبقاء على الرابط. [دليل Google لتطبيقات الويب](https://developers.google.com/apps-script/guides/web)
5. ارفع ملفات المشروع إلى مستودع عام على GitHub بعد وضع رابط `/exec` في [config.js](config.js). في **Settings → Pages** اختر **Deploy from a branch**، ثم فرع `main` والمجلد `/(root)` واضغط **Save**. بعد اكتمال النشر استخدم رابط Pages. [دليل GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
6. افتح `admin.html` من رابط الموقع. سجّل الدخول بكلمة المرور المؤقتة وغيّرها من **الإعدادات ← تغيير كلمة المرور**، ثم سجّل الدخول مجددًا.
7. أنشئ الفصل الأول من **الفصول**. من **الطلاب** أضف الأسماء كما هي مسجّلة لدى المعهد واختر المجموعة لكل طالب في الفصل. يمكنك لصق الأسماء دفعة واحدة وإسناد المعرّف نفسه للإخوة. من **المقررات** أضف الكتب والسلاسل وحدّد المجموعات. بعدها شارك رابط الصفحة الرئيسية مع أولياء الأمور.
8. في الفصل التالي استخدم معالج **إنشاء فصل** لنسخ قائمة الطلاب والمقررات اختياريًا، ثم راجع المجموعات واختر **اجعله الفصل الحالي**. تظهر الفصول السابقة للأسر للقراءة عند فتح صفحة الطالب.

## إدارة البيانات والخصوصية

- على الهاتف، تظهر طريقة إضافة التطبيق إلى الشاشة الرئيسية مرة واحدة بعد التعرّف على الأسرة، ويمكن فتحها مجددًا من رابط «إضافة للشاشة الرئيسية» أسفل صفحة ولي الأمر. عند تثبيته، يفتح من أيقونة «جيل الأمل». بعض أجهزة Apple تطلب الاسم عند أول فتح من الأيقونة لأن حفظ التسجيل المحلي منفصل عن المتصفح.
- من صفحة الطالب لدى المشرف، اختر الفصل واضغط «إضافة مقرر خاص» لإسناد كتاب أو سلسلة لهذا الطالب. يظهر المقرر في صفحته لدى ولي الأمر ويدخل في نسبة إنجاز الفصل. تبدأ المقررات الخاصة بالعمل بعد نشر أحدث إصدار من `Code.gs`.
- من صفحة الطالب لدى المشرف، اختر الفصل واضغط «استبعاد من مقررات الطالب» بجانب مقرر أساسي. يختفي المقرر من صفحة ولي الأمر ومن نسبة الإنجاز والتقرير الأسبوعي لهذا الطالب. يعيد خيار «إعادة إلى مقررات الطالب» المقرر وتقدّمه المسجّل.
- في نموذج إضافة أو تعديل سلسلة، اكتب أرقام الحلقات غير المقرّرة مثل «٧، ١٢». تحتفظ الحلقات الأخرى بترقيمها الأصلي، وتُحسب نسبة الإنجاز من الحلقات المقرّرة. لتفعيل الخيارين حدّث إصدار نشر Apps Script الحالي. يضيف السكربت أعمدة الاستبعاد وتبويبه عند أول حفظ على الجداول القديمة.
- في صفحة الطالب لدى المشرف، تعرض «الإنجازات الأسبوعية» آخر تقدّم لكل مقرر أُجري عليه تحديث خلال الأسبوع. يبدأ الأسبوع الأول في تاريخ بداية الفصل. تمتد الأسابيع لسبعة أيام، ويقف الأسبوع الأخير عند تاريخ النهاية. يظهر تاريخ الإتمام في أسبوع آخر إتمام قائم بعد التصحيحات.
- يفتح زر «فتح التقرير الأسبوعي في Google Sheets» جدولًا خاصًا للفصل المحدد ويحدّث بياناته عند كل فتح. يضم التقرير ورقة لكل مجموعة وصفًا لكل طالب وأسبوع، مع صف إضافي لكل مقرر عند تعدد الإنجازات. يعتمد فتحه على صلاحيات Google Drive لحساب المشرف.
- يحتاج زر Google Sheets وحذف المقررات إلى نشر أحدث إصدار من `Code.gs` على رابط تطبيق الويب الحالي. مع النسخ الأقدم، يظهر خيار تنزيل Excel. يحتفظ السكربت بمعرّف كل ملف تقرير في مفتاح `WeeklyReport:<SemesterId>` في جدول الإعدادات الخاص، ويعيد استخدام الملف نفسه. تُعاد كتابة أعمدة التقرير A:H عند تحديثه. يمكن حذف المقرر قبل تسجيل أي تقدّم عليه، وتتيح الأرشفة إخفاء المقررات ذات السجل مع الاحتفاظ ببياناتها.
- ألغِ تسجيل أجهزة أسرة واحدة أو جميع الأسر من **الإعدادات**. يمكن إلغاء أجهزة أسرة يدويًا برفع `TokenVersion` في صفوف تلك الأسرة. تعتمد النسخة الفعّالة على أكبر قيمة بين صفوف الأسرة، بما فيها الصفوف غير النشطة. أعطِ كل أسرة معرّفًا مستقلًا وأبقِ معرفات الأسر القديمة غير قابلة لإعادة الاستخدام.
- أسماء الطلاب وملفات CSV المصدّرة ونسخ الجدول تخص المعهد. أبقِها في مساحة خاصة. احتفظ بنسخة أسبوعية خاصة من Google Sheet. تتطلب الاستعادة إلى جدول جديد تهيئة سكربت ذلك الجدول ونشره وتحديث رابط الخدمة.
- التعريف باسم الطالب يتيح التسجيل لمن يعرف الاسم المسجّل. تقلّل حدود المحاولات من التخمين، وتظل صلاحيته أقل من نظام بمصادقة مستقلة. بعد التعريف يحفظ المتصفح رمز الجهاز وآخر نسخة من بيانات الأسرة وقائمة الإدخالات المعلّقة على الجهاز. استخدم **هذا ليس جهازي / تسجيل الخروج** عند استخدام جهاز مشترك.
- إذا كان الاسم في الجدول ثنائيًا، يقبل التطبيق الاسم المسجّل أو الاسم الثلاثي المطابق في الاسم الأول والكنية. للمطابقة الكاملة أولوية، ويطلب التطبيق اسمًا أوضح عند وجود أكثر من تطابق.
- يُحفظ إدخال ولي الأمر بتاريخ وصوله إلى الخادم في المنطقة الزمنية المحددة، ويشمل ذلك الإدخال الذي أُرسل بعد عودة الاتصال. إذا تغيّر الفصل قبل مزامنة إدخال، تظهر رسالة بالعملية المعلّقة. يمكن للمشرف إدخالها في الفصل المعني بتاريخها.
- تعارضت صياغتا رسالة الاسم المكرر في المواصفة. اعتمدت الشاشة رسالة القسم 4.2 لطلب اسم رابع عند التطابق المتعدد، مع نفس زمن الانتظار وحدود المحاولات المستخدمة للاسم المجهول.
- تتوافر ملفات CSV فارغة في [template](template) وأمثلة وهمية اختيارية في [examples](examples). ينشئ الإعداد التبويبات فارغة من الطلاب والمقررات والفصول. حقول كلمة المرور يولّدها الإعداد.

## تعديل الجدول مباشرة

احتفظ بالتبويبات وعناوين الصف الأول كما هي. يُفضّل ضبط أعمدة المعرّفات والتواريخ على **نص عادي** عند الإدخال اليدوي. استخدم معرّفات ASCII مميزة وثابتة، وأسماء مجموعات مطابقة لـ `GroupList`. راجع الترابط بين الجداول عند تعديل معرّف، وتجنّب تعديل الجدول بوقت إجراء تعديلات من لوحة المشرف.

| التبويب | الاستخدام |
| --- | --- |
| `Settings` | `GroupList` قائمة JSON أو عناصر مفصولة بفواصل. `TimeZone` مثل `Asia/Riyadh`. تولّد الواجهة `AdminHash` و`AdminSalt` معًا. إذا فُقدت كلمة المرور، يستطيع المالك إفراغ قيمتيهما وإعادة تشغيل `setup()` بكلمة مؤقتة جديدة. |
| `Students` | صف لكل طالب. `Active` يقبل `TRUE` أو `FALSE`. استخدم التعطيل للطالب الذي له فصل أو سجل. |
| `Semesters` | التواريخ بصيغة `YYYY-MM-DD`. عيّن فصلًا واحدًا في `Settings.CurrentSemesterId`، واضبط `IsCurrent` في هذا الصف فقط. عند غياب معرّف حالي صالح يستخدم التطبيق أول صف محدد كحالي. |
| `StudentSemesters` | صف واحد لكل طالب وفصل، مع المجموعة. ينسخ المعالج مجموعات الطلاب النشطين من الفصل المصدر ويتيح تعديلها. |
| `Items` | `Groups` قائمة JSON أو قائمة بفواصل. `Type` هو `book` أو `series`. `Total` عدد صحيح موجب، حتى 100 ألف صفحة للكتاب أو ألف حلقة للسلسلة. `Order` يحدد الترتيب. `Archived=TRUE` يخفي المقرر عن الأسر. |
| `PersonalItems` | مقررات فردية يربطها `StudentId` بطالب و`SemesterId` بفصل. يُنشأ التبويب عند أول إضافة إذا كان الجدول من إصدار سابق. استخدم معرّف مقرر فريدًا على مستوى التبويبين. نسخ مقررات الفصل ينقل المقررات الجماعية. |
| `ItemExemptions` | يربط استبعاد مقرر أساسي بطالب وفصل. القيمة `Exempt=TRUE` تخفي المقرر عن الطالب. عمود `ExcludedEpisodes` في تبويبي المقررات يحفظ قائمة أرقام الحلقات المستبعدة. |
| `Progress` | `Timestamp` توقيت ISO و`Date` التاريخ المحلي. الصف المعتاد `Kind` هو `page` أو `episode` أو `finish`، و`Action` هو `add` أو `remove`. اجعل `Source` بقيمة `admin` عند إدخال صف يدويًا. |
| `Audit` | يسجّل إجراءات المشرف وتوقيتها. |

تحتفظ صفحة الكتاب بآخر تقدّم حتى بعد التصحيح لصفحة أقل. تُسجّل عمليات المشرف على التقدّم بإضافة صف جديد؛ `VoidsEventId` يشير للإدخال المستبدل، و`void` يحذفه من الحالة المعروضة مع إبقاء سجل المراجعة. يدعم التطبيق الصفوف الأصلية دون المعرّفات الإضافية. اترك `RequestId` فارغًا في الصفوف اليدوية. عند إضافة بيانات بأثر رجعي استعمل توقيت ISO يقع في اليوم المحلي نفسه لضمان ترتيب سجل الكتاب.

## الفحص

شغّل `node --test tests/*.test.mjs` باستخدام Node.js 20 أو أحدث. اتّبع [قائمة التحقق اليدوية](tests/manual-checklist.md) على رابط الاختبار بعد نشره.

---

## English

Jeel Al-Amal is an Arabic RTL tracker for home reading and video/audio series. The static site uses GitHub Pages and the web app uses a private Google Sheet.

1. Create a blank Google Sheet under the center’s account. Keep sharing **Restricted**. Open **Extensions → Apps Script** and paste [Code.gs](apps-script/Code.gs). The included [manifest](apps-script/appsscript.json) is available if you want to configure the project explicitly.
2. Enter a unique temporary password of at least 12 characters in the `initialPassword` line inside `setup()`. Save, select `setup`, run it once, and authorize the script. It creates the tabs, hashes the password, and generates signing keys. Clear the password from the code and save again before deploying.
3. Choose **Deploy → New deployment → Web app**. Choose **Execute as me** and **Who has access: Anyone**. Copy the URL ending in `/exec`. A private browser window should display the JSON health response with `ready`. To publish future backend changes while keeping the URL, edit the existing deployment and select a new version. [Google Apps Script web app guide](https://developers.google.com/apps-script/guides/web)
4. Set `API_URL` in [config.js](config.js). Upload the project files to your public GitHub repository. Under **Settings → Pages**, select **Deploy from a branch**, `main`, and `/(root)`. Save and open the Pages URL once the deployment is ready. [GitHub Pages publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
5. Open `admin.html`. Use the temporary password and change it under **الإعدادات → تغيير كلمة المرور**. Log back in, create the first semester under **الفصول**, add students and groups under **الطلاب**, and add curriculum under **المقررات**. Reuse a family ID for siblings. Share the main Pages URL with parents.
6. For later semesters, use the wizard to copy a previous roster and optionally the active curriculum. Adjust groups or leave graduates unassigned. Mark the new semester current when ready.

**Operations.** Settings can revoke devices for one family or all families. In the Sheet, increasing the largest `TokenVersion` used by a family also revokes its devices. Keep an access-restricted weekly Sheet copy. For a restore into a new spreadsheet, set up and deploy its bound script and update the frontend URL. Keep real records, exported CSVs, Sheet links, and credentials out of the public repository. Parent name identification grants access to anyone who knows the recorded name. Devices retain their token, last family view, and queued changes locally. Use sign-out on shared devices.

**Sheet editing.** See the schema table above and the headers in [template](template). IDs should be unique, stable ASCII strings. Format identifiers and date columns as plain text where practical. Set both `CurrentSemesterId` and the selected semester’s `IsCurrent` when switching manually. The three trailing Progress columns support stable event IDs, idempotent retries, and append-only supervisor corrections. Leave these columns blank for a simple manual log entry. Deactivate students with historical records and archive outdated items. [examples](examples) contains explicitly fictional, optional CSVs. The app starts with empty operational tables. Offline entries use the configured local date at the time the server accepts them.

**Verification.** Run `node --test tests/*.test.mjs` with Node.js 20 or newer. Use the [manual checklist](tests/manual-checklist.md) on the deployed test site.

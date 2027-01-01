# Seed — دستیار صوتی ۱۰۰٪ آفلاین اندروید (TinyASR تلگرام + GitHub Auto-Build)

این پروژه **کاملاً بدون مجوز اینترنت** (`INTERNET` در مانیفست وجود ندارد) ساخته می‌شود و از **GitHub Actions** برای ساخت خودکار فایل نصبی `.apk` استفاده می‌کند.

## ساخت خودکار APK از طریق GitHub (بدون نیاز به Android Studio)
1. این پروژه را در یک مخزن جدید GitHub Push کنید:
```bash
git init
git add .
git commit -m "Initial Seed offline TinyASR app"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```
2. وارد تب **Actions** در مخزن گیت‌هاب شوید.
3. ورک‌فلو `Build Offline Seed APK` به‌صورت خودکار:
   - موتور رسمی `dkaraush/tinyasr` را کلون و `libtinyasr.a` را برای `arm64-v8a` کامپایل می‌کند.
   - مدل آفلاین **`en-fa.tzf`** و **`silero_vad.onnx`** را از `TelegramMessenger/TinyASR` دانلود کرده داخل APK قرار می‌دهد.
   - موتور صوتی آفلاین **`sherpa-onnx`** و صدای طبیعی فارسی **`vits-piper-fa_IR-amir-medium`** (Piper VITS) را دانلود و داخل APK قرار می‌دهد تا بدون اینترنت و بدون پک فارسی گوگل با صدای واضح فارسی پاسخ دهد.
   - فایل `app-debug.apk` را می‌سازد و هم در **Artifacts** و هم در بخش **Releases** آپلود می‌کند.
4. از گوشی خود وارد **GitHub → Releases** شوید، APK را دانلود و نصب کنید.

## تنظیمات یک‌باره روی گوشی (مثل Samsung Bixby)
1. اپ **Seed** را باز کنید و روی **«فعال‌سازی سرویس»** بزنید تا مجوز میکروفون، مخاطبین، تماس و بلوتوث داده شود.
2. گزینه **«ثبت ۳ مرحله‌ای صدای صاحب گوشی»** را بزنید و ۳ جمله را ضبط و ذخیره کنید.
3. در **Digital assistant app** گزینه **Seed** را انتخاب کنید.
4. در **Accessibility** سرویس **Seed** را روشن کنید تا کنترل همه اپلیکیشن‌ها (کلیک، اسکرول، بازگشت، هوم) فعال شود.
5. **Display over other apps** و **Battery → Unrestricted** را فعال کنید.

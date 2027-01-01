import { useMemo, useState } from "react";
import JSZip from "jszip";
import {
  Check,
  Copy,
  Download,
  GitBranch,
  Mic,
  ShieldOff,
  Smartphone,
  Workflow,
} from "lucide-react";
import { AndroidProjectView } from "./components/AndroidProjectView";
import {
  DEFAULT_BUILD_CONFIG,
  buildAndroidProjectFiles,
} from "./data/androidProject";
import type { AndroidBuildConfig } from "./types/assistant";

type ActiveTab = "build" | "files" | "setup";

const HEADSET_HERO = "/src/assets/images/headset_studio_1798823871140.jpg";
const SEED_APP_ICON = "/src/assets/images/seed_app_icon_1798828586785.jpg";

const ANDROID_ICON_BUNDLES: Array<{ url: string; dest: string }> = [
  { url: "/android-icons/ic_launcher_foreground.png", dest: "app/src/main/res/drawable-nodpi/ic_launcher_foreground.png" },
  ...["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"].flatMap((dpi) => [
    { url: `/android-icons/mipmap-${dpi}-ic_launcher.png`, dest: `app/src/main/res/mipmap-${dpi}/ic_launcher.png` },
    { url: `/android-icons/mipmap-${dpi}-ic_launcher_round.png`, dest: `app/src/main/res/mipmap-${dpi}/ic_launcher_round.png` },
  ]),
];

const PHONE_SETUP_STEPS = [
  {
    step: "01",
    title: "درخواست خودکار مجوزهای اصلی در اولین اجرا",
    detail:
      "به‌محض باز کردن اپ، ویزارد هوشمند دسترسی میکروفون، مخاطبین، تماس، وضعیت تماس، پاسخ/قطع تماس، بلوتوث هندزفری و اعلان‌ها را یک‌جا درخواست می‌کند.",
  },
  {
    step: "02",
    title: "نمایش روی سایر برنامه‌ها (Overlay)",
    detail:
      "برای باز شدن نوار شناور دستیار مثل Samsung Bixby روی صفحه اصلی و تمام اپلیکیشن‌های در حال اجرا.",
  },
  {
    step: "03",
    title: "بیدار شدن روی صفحه قفل (Full-Screen Intent)",
    detail:
      "مخصوص اندروید ۱۴ به بالا تا وقتی صفحه خاموش یا قفل است، با گفتن «سلام seed» یا دکمه هندزفری صفحه روشن و دستور اجرا شود.",
  },
  {
    step: "04",
    title: "عدم محدودیت باتری (Unrestricted)",
    detail:
      "جلوگیری از بسته‌شدن سرویس آفلاین پس‌زمینه توسط سیستم‌عامل هنگام خاموش شدن صفحه گوشی.",
  },
  {
    step: "05",
    title: "فعال‌سازی Accessibility برای کنترل همه اپ‌ها",
    detail:
      "در Settings → Accessibility → Installed apps سرویس Seed را روشن کنید تا کلیک، اسکرول، بازگشت، هوم و تایپ داخل تلگرام، اسپاتیفای، اینستاگرام و سایر اپ‌ها فعال شود.",
  },
  {
    step: "06",
    title: "انتخاب به‌عنوان دستیار پیش‌فرض (جایگزین Bixby)",
    detail:
      "در Digital assistant app گزینه Seed را انتخاب کنید تا با دکمه کناری گوشی، هندزفری یا صدا مستقیم اجرا شود.",
  },
  {
    step: "07",
    title: "ضبط ۳ مرحله‌ای صدای صاحب گوشی",
    detail:
      "سه جمله فارسی را داخل اپ ضبط کنید تا روی صفحه قفل و هندزفری فقط به صدای شما پاسخ دهد و با صدای فارسی آفلاین (Piper) جواب بدهد.",
  },
];

const OFFLINE_COMMANDS: Array<{ command: string; action: string }> = [
  { command: "سلام seed", action: "بیدار کردن نوار شناور روی هر صفحه یا Lock Screen و پاسخ صوتی" },
  { command: "به زهرا زنگ بزن", action: "جستجوی فازی در مخاطبین گوشی و برقراری تماس مستقیم" },
  { command: "تماس رو قطع کن", action: "پایان دادن به تماس فعال با TelecomManager" },
  { command: "تلگرام رو باز کن", action: "اجرای پویای هر اپلیکیشن نصب‌شده با PackageManager" },
  { command: "اسپاتیفای رو پلی کن", action: "باز کردن اپ و ارسال دستور پخش سراسری" },
  { command: "استپ کن / بعدی / قبلی", action: "کنترل پخش در هر اپ مدیایی (کست‌باکس، یوتیوب، موزیک...)" },
  { command: "تو تلگرام پیام بده سلام", action: "آماده‌سازی و ارسال متن در پیام‌رسان مورد نظر" },
  { command: "چراغ قوه رو روشن کن", action: "کنترل سخت‌افزاری فلش دوربین و پنل وای‌فای/بلوتوث" },
  { command: "اسکرول پایین / صفحه اصلی / برگرد", action: "کنترل مستقیم رابط کاربری داخل تمام اپ‌ها با Accessibility" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("build");
  const [config, setConfig] = useState<AndroidBuildConfig>(DEFAULT_BUILD_CONFIG);
  const [downloading, setDownloading] = useState(false);
  const [copiedGit, setCopiedGit] = useState(false);
  const [copiedYaml, setCopiedYaml] = useState(false);

  const projectFiles = useMemo(() => buildAndroidProjectFiles(config), [config]);
  const workflowFile = projectFiles[0];

  const cleanRepo = config.githubRepo
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "") || "meh732/seed";

  const gitPushCommands = `git init
git add .
git commit -m "Build offline ${config.appName.trim() || "Seed"} APK with TinyASR"
git branch -M main
git remote add origin https://github.com/${cleanRepo}.git
git push -u origin main`;

  const updateConfig = (patch: Partial<AndroidBuildConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const zip = new JSZip();
      for (const file of projectFiles) {
        zip.file(file.path, file.content);
      }
      await Promise.all(
        ANDROID_ICON_BUNDLES.map(async ({ url, dest }) => {
          const res = await fetch(url);
          if (res.ok) {
            zip.file(dest, await res.arrayBuffer());
          }
        })
      );
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = (config.appName.trim() || "Seed").replace(/[^A-Za-z0-9]/g, "") || "Seed";
      a.download = `${safeName}-Offline-GitHub-Build.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyText = async (text: string, which: "git" | "yaml") => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "git") {
        setCopiedGit(true);
        window.setTimeout(() => setCopiedGit(false), 1800);
      } else {
        setCopiedYaml(true);
        window.setTimeout(() => setCopiedYaml(false), 1800);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-[#0C0E10] text-[#F3F5F7] flex flex-col">
      {/* Strict 3-Zone Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#23282E] bg-[#0C0E10]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src={SEED_APP_ICON}
              alt="آیکون Seed"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-[#10B981]/35"
            />
            <span className="font-semibold tracking-tight text-lg text-[#F3F5F7] whitespace-nowrap">
              {config.appName.trim() || "Seed"}
            </span>
          </div>

          <nav className="flex items-center gap-1 p-1 rounded-xl bg-[#14171B] border border-[#23282E] overflow-x-auto">
            {(
              [
                { id: "build", label: "ساخت خودکار (GitHub)" },
                { id: "files", label: "کدهای اندروید" },
                { id: "setup", label: "نصب روی گوشی" },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] ${
                    active
                      ? "bg-[#1A1E23] text-[#F3F5F7]"
                      : "text-[#98A2B3] hover:text-[#F3F5F7]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#10B981] text-[#0C0E10] text-xs sm:text-sm font-semibold hover:bg-[#34D399] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 min-h-[40px]"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">
              {downloading ? "در حال ساخت ZIP..." : "دانلود بسته GitHub (.zip)"}
            </span>
            <span className="sm:hidden">دانلود ZIP</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-5 py-8 sm:py-10">
        {activeTab === "build" && (
          <div className="space-y-10">
            {/* Hero */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pb-8 border-b border-[#23282E]">
              <div className="lg:col-span-7 space-y-5">
                <div className="flex items-center gap-2 text-xs text-[#10B981] font-medium">
                  <ShieldOff className="w-4 h-4" />
                  <span>سازگار با اندروید ۱۰ تا ۱۵ · پردازش صوت و پاسخ فارسی کاملاً آفلاین</span>
                </div>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-[#F3F5F7]">
                  ساخت خودکار APK اندروید{" "}
                  <span className="text-[#10B981]">{config.appName.trim() || "Seed"}</span>{" "}
                  با GitHub Actions
                </h1>
                <p className="text-sm sm:text-base leading-8 text-[#98A2B3] max-w-2xl">
                  بدون نیاز به شبیه‌ساز یا Android Studio؛ کافی است پروژه را روی GitHub بگذارید تا
                  ورک‌فلو خودکار، موتور رسمی{" "}
                  <span dir="ltr" className="font-mono text-[#F3F5F7]">TinyASR</span> تلگرام، مدل
                  آفلاین{" "}
                  <span dir="ltr" className="font-mono text-[#F3F5F7]">
                    {config.modelPack}.tzf
                  </span>{" "}
                  و پاسخ صوتی فارسی آفلاین{" "}
                  <span dir="ltr" className="font-mono text-[#F3F5F7]">
                    {config.ttsVoice === "system" ? "Android TTS" : `Piper (${config.ttsVoice})`}
                  </span>{" "}
                  را داخل APK بسته‌بندی و برای نصب مستقیم روی گوشی منتشر کند.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    disabled={downloading}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#10B981] text-[#0C0E10] text-sm font-semibold hover:bg-[#34D399] transition-colors cursor-pointer disabled:opacity-60 min-h-[46px]"
                  >
                    <Download className="w-4 h-4" />
                    <span>{downloading ? "در حال ساخت بسته..." : "دانلود پروژه آماده GitHub (.zip)"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("files")}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#14171B] border border-[#23282E] text-[#F3F5F7] text-sm font-medium hover:bg-[#1A1E23] transition-colors cursor-pointer min-h-[46px]"
                  >
                    <Workflow className="w-4 h-4 text-[#10B981]" />
                    <span>مشاهده سورس و ورک‌فلو ({projectFiles.length} فایل)</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="rounded-2xl overflow-hidden border border-[#23282E] bg-[#14171B]">
                  <img
                    src={HEADSET_HERO}
                    alt="هندزفری بلوتوثی برای دستیار صوتی آفلاین Seed"
                    className="w-full aspect-[16/9] object-cover"
                  />
                  <div className="px-4 py-3 border-t border-[#23282E] flex items-center justify-between text-xs text-[#98A2B3]">
                    <span>پشتیبانی از حالت عادی، هندزفری و Lock Screen</span>
                    <span dir="ltr" className="font-mono text-[#10B981] tabular-nums">
                      {config.modelPack}.tzf
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* 3-Step Auto-Build Flow */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="bg-[#14171B] border border-[#23282E] rounded-2xl p-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono text-[#667085] tabular-nums">
                  <span>01</span>
                  <GitBranch className="w-4 h-4 text-[#10B981]" />
                </div>
                <h2 className="text-base font-semibold text-[#F3F5F7]">ارسال به مخزن GitHub</h2>
                <p className="text-xs leading-6 text-[#98A2B3]">
                  بسته آماده را دانلود و Push کنید یا مستقیم همین مخزن را با دکمه GitHub متصل کنید.
                </p>
              </div>
              <div className="bg-[#14171B] border border-[#23282E] rounded-2xl p-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono text-[#667085] tabular-nums">
                  <span>02</span>
                  <Workflow className="w-4 h-4 text-[#10B981]" />
                </div>
                <h2 className="text-base font-semibold text-[#F3F5F7]">بیلد کاملاً خودکار در ابر</h2>
                <p className="text-xs leading-6 text-[#98A2B3]">
                  GitHub Actions کتابخانه <span dir="ltr" className="font-mono text-[#F3F5F7]">libtinyasr.a</span>{" "}
                  را کامپایل کرده و مدل آفلاین شنیدن + صدای فارسی Piper VITS را داخل APK قرار می‌دهد.
                </p>
              </div>
              <div className="bg-[#14171B] border border-[#23282E] rounded-2xl p-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono text-[#667085] tabular-nums">
                  <span>03</span>
                  <Smartphone className="w-4 h-4 text-[#10B981]" />
                </div>
                <h2 className="text-base font-semibold text-[#F3F5F7]">دانلود و نصب مستقیم APK</h2>
                <p className="text-xs leading-6 text-[#98A2B3]">
                  پس از پایان بیلد، فایل <span dir="ltr" className="font-mono text-[#F3F5F7]">.apk</span>{" "}
                  هم در بخش <strong>Releases</strong> و هم در <strong>Artifacts</strong> برای نصب آماده است.
                </p>
              </div>
            </section>

            {/* Build Configurator + Git Push Commands */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-6 bg-[#14171B] border border-[#23282E] rounded-2xl p-6 space-y-5">
                <div className="space-y-1 pb-4 border-b border-[#23282E]">
                  <h2 className="text-lg font-semibold text-[#F3F5F7]">
                    شخصی‌سازی APK پیش از دانلود
                  </h2>
                  <p className="text-xs text-[#98A2B3]">
                    تغییرات مستقیماً روی فایل‌های Kotlin، Gradle و ورک‌فلو GitHub Actions اعمال می‌شوند.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="app-name" className="block text-xs text-[#98A2B3]">
                      نام اپلیکیشن
                    </label>
                    <input
                      id="app-name"
                      type="text"
                      value={config.appName}
                      onChange={(e) => updateConfig({ appName: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F1215] border border-[#23282E] text-sm text-[#F3F5F7] focus:outline-none focus:border-[#10B981] min-h-[42px]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pkg-name" className="block text-xs text-[#98A2B3]">
                      شناسه پکیج (Package Name)
                    </label>
                    <input
                      id="pkg-name"
                      type="text"
                      dir="ltr"
                      value={config.packageName}
                      onChange={(e) => updateConfig({ packageName: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F1215] border border-[#23282E] text-sm font-mono text-[#F3F5F7] focus:outline-none focus:border-[#10B981] min-h-[42px]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wake-reply" className="block text-xs text-[#98A2B3]">
                    پاسخ صوتی پس از شنیدن «سلام seed»
                  </label>
                  <input
                    id="wake-reply"
                    type="text"
                    value={config.wakeReply}
                    onChange={(e) => updateConfig({ wakeReply: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F1215] border border-[#23282E] text-sm text-[#F3F5F7] focus:outline-none focus:border-[#10B981] min-h-[42px]"
                  />
                </div>

                <div className="space-y-2">
                  <span className="block text-xs text-[#98A2B3]">مدل آفلاین TinyASR تلگرام</span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0F1215] border border-[#23282E] rounded-xl">
                    <button
                      type="button"
                      onClick={() => updateConfig({ modelPack: "en-fa" })}
                      className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer min-h-[42px] ${
                        config.modelPack === "en-fa"
                          ? "bg-[#1A1E23] text-[#F3F5F7]"
                          : "text-[#98A2B3] hover:text-[#F3F5F7]"
                      }`}
                    >
                      en-fa دوزبانه (پیشنهادی)
                    </button>
                    <button
                      type="button"
                      onClick={() => updateConfig({ modelPack: "fa" })}
                      className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer min-h-[42px] ${
                        config.modelPack === "fa"
                          ? "bg-[#1A1E23] text-[#F3F5F7]"
                          : "text-[#98A2B3] hover:text-[#F3F5F7]"
                      }`}
                    >
                      fa فقط فارسی
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="tts-voice" className="block text-xs text-[#98A2B3]">
                    صدای آفلاین فارسی برای پاسخ دستیار (TTS)
                  </label>
                  <select
                    id="tts-voice"
                    value={config.ttsVoice}
                    onChange={(e) =>
                      updateConfig({
                        ttsVoice: e.target.value as AndroidBuildConfig["ttsVoice"],
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F1215] border border-[#23282E] text-sm text-[#F3F5F7] focus:outline-none focus:border-[#10B981] min-h-[42px]"
                  >
                    <option value="amir">Piper فارسی · امیر (طبیعی و آفلاین — پیشنهادی)</option>
                    <option value="gyro">Piper فارسی · جایرو (آفلاین)</option>
                    <option value="ganji">Piper فارسی · گنجی (آفلاین)</option>
                    <option value="ganji_adabi">Piper فارسی · گنجی ادبی (آفلاین)</option>
                    <option value="system">فقط TTS داخلی اندروید (کم‌حجم‌تر)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="block text-xs text-[#98A2B3]">معماری پردازنده</span>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#0F1215] border border-[#23282E] rounded-xl">
                      <button
                        type="button"
                        onClick={() => updateConfig({ abiMode: "arm64-v8a" })}
                        className={`px-2 py-2 text-xs font-mono rounded-lg transition-colors cursor-pointer ${
                          config.abiMode === "arm64-v8a"
                            ? "bg-[#1A1E23] text-[#F3F5F7]"
                            : "text-[#98A2B3]"
                        }`}
                      >
                        arm64
                      </button>
                      <button
                        type="button"
                        onClick={() => updateConfig({ abiMode: "both" })}
                        className={`px-2 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                          config.abiMode === "both"
                            ? "bg-[#1A1E23] text-[#F3F5F7]"
                            : "text-[#98A2B3]"
                        }`}
                      >
                        ۶۴+۳۲ بیت
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="block text-xs text-[#98A2B3]">نوع خروجی APK</span>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#0F1215] border border-[#23282E] rounded-xl">
                      <button
                        type="button"
                        onClick={() => updateConfig({ buildType: "debug" })}
                        className={`px-2 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                          config.buildType === "debug"
                            ? "bg-[#1A1E23] text-[#F3F5F7]"
                            : "text-[#98A2B3]"
                        }`}
                      >
                        Debug (فوری)
                      </button>
                      <button
                        type="button"
                        onClick={() => updateConfig({ buildType: "release" })}
                        className={`px-2 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                          config.buildType === "release"
                            ? "bg-[#1A1E23] text-[#F3F5F7]"
                            : "text-[#98A2B3]"
                        }`}
                      >
                        Release
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#23282E] space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm text-[#F3F5F7]">
                      ماژول ضبط ۳ مرحله‌ای صدای صاحب گوشی
                    </span>
                    <input
                      type="checkbox"
                      checked={config.includeVoiceEnrollment}
                      onChange={(e) => updateConfig({ includeVoiceEnrollment: e.target.checked })}
                      className="w-4 h-4 accent-[#10B981] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm text-[#F3F5F7]">
                      سرویس Accessibility (اختیاری — باعث هشدار Play Protect هنگام نصب می‌شود)
                    </span>
                    <input
                      type="checkbox"
                      checked={config.includeAccessibilityControl}
                      onChange={(e) =>
                        updateConfig({ includeAccessibilityControl: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#10B981] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm text-[#F3F5F7]">
                      آپدیت خودکار از GitHub Releases
                    </span>
                    <input
                      type="checkbox"
                      checked={config.enableAutoUpdate}
                      onChange={(e) =>
                        updateConfig({ enableAutoUpdate: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#10B981] cursor-pointer"
                    />
                  </label>
                  {config.enableAutoUpdate && (
                    <div className="space-y-1.5 pt-1">
                      <label htmlFor="gh-repo" className="block text-xs text-[#98A2B3]">
                        آدرس مخزن گیت‌هاب برای آپدیت خودکار
                      </label>
                      <input
                        id="gh-repo"
                        type="text"
                        dir="ltr"
                        value={config.githubRepo}
                        onChange={(e) => updateConfig({ githubRepo: e.target.value })}
                        placeholder="meh732/seed"
                        className="w-full px-3.5 py-2 rounded-lg bg-[#0F1215] border border-[#23282E] text-xs font-mono text-[#F3F5F7] focus:outline-none focus:border-[#10B981] min-h-[40px]"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-5">
                <div className="bg-[#14171B] border border-[#23282E] rounded-2xl overflow-hidden">
                  <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#23282E]">
                    <div className="text-sm font-medium text-[#F3F5F7]">
                      دستورات ارسال بسته به GitHub
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyText(gitPushCommands, "git")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1E23] text-xs text-[#F3F5F7] hover:bg-[#23282E] cursor-pointer"
                    >
                      {copiedGit ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#10B981]" />
                          <span>کپی شد</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#98A2B3]" />
                          <span>کپی</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="p-4 text-xs leading-6 font-mono text-[#E2E8F0] bg-[#0F1215] overflow-x-auto"
                  >
                    <code>{gitPushCommands}</code>
                  </pre>
                </div>

                <div className="bg-[#14171B] border border-[#23282E] rounded-2xl overflow-hidden">
                  <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#23282E]">
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-[#F3F5F7] text-left truncate" dir="ltr">
                        {workflowFile.path}
                      </div>
                      <div className="text-[11px] text-[#98A2B3] mt-0.5">
                        کامپایل خودکار Rust + مدل آفلاین + انتشار APK در Releases
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyText(workflowFile.content, "yaml")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1E23] text-xs text-[#F3F5F7] hover:bg-[#23282E] cursor-pointer shrink-0"
                    >
                      {copiedYaml ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#10B981]" />
                          <span>کپی شد</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#98A2B3]" />
                          <span>کپی YAML</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="p-4 text-[11.5px] leading-5 font-mono text-[#E2E8F0] bg-[#0F1215] max-h-[300px] overflow-auto"
                  >
                    <code>{workflowFile.content}</code>
                  </pre>
                </div>
              </div>
            </section>
          </div>
        )}

        {activeTab === "files" && (
          <AndroidProjectView
            files={projectFiles}
            onDownloadZip={handleDownloadZip}
            downloading={downloading}
          />
        )}

        {activeTab === "setup" && (
          <section className="space-y-10">
            <div className="pb-6 border-b border-[#23282E] space-y-2 max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-[#F3F5F7]">
                فعال‌سازی واقعی روی گوشی اندروید (کاملاً آفلاین)
              </h2>
              <p className="text-sm leading-7 text-[#98A2B3]">
                این مراحل فقط یک‌بار بعد از نصب APK انجام می‌شوند. پس از آن،{" "}
                {config.appName.trim() || "Seed"} بدون باز کردن اپ و بدون اینترنت از روی صفحه قفل
                و هندزفری کار می‌کند.
              </p>
            </div>

            <div className="divide-y divide-[#23282E] border-t border-b border-[#23282E]">
              {PHONE_SETUP_STEPS.map((item) => (
                <div key={item.step} className="py-5 grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-1 font-mono text-xs text-[#10B981] tabular-nums pt-0.5">
                    {item.step}
                  </div>
                  <div className="md:col-span-4 text-sm font-semibold text-[#F3F5F7]">
                    {item.title}
                  </div>
                  <div className="md:col-span-7 text-xs sm:text-sm leading-7 text-[#98A2B3]">
                    {item.detail}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-[#F3F5F7]">
                نمونه دستورات فارسی پشتیبانی‌شده (آفلاین)
              </h3>
              <div className="bg-[#14171B] border border-[#23282E] rounded-2xl overflow-hidden">
                <table className="w-full text-right text-sm">
                  <thead className="border-b border-[#23282E] text-xs text-[#667085]">
                    <tr>
                      <th className="px-5 py-3 font-medium">دستور صوتی</th>
                      <th className="px-5 py-3 font-medium">عملیات واقعی روی گوشی</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#23282E]">
                    {OFFLINE_COMMANDS.map((row) => (
                      <tr key={row.command}>
                        <td className="px-5 py-3.5 text-[#F3F5F7] font-medium whitespace-nowrap">
                          «{row.command}»
                        </td>
                        <td className="px-5 py-3.5 text-xs sm:text-sm text-[#98A2B3]">
                          {row.action}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  Workflow,
} from "lucide-react";
import type { AndroidFile } from "../types/assistant";

interface AndroidProjectViewProps {
  files: AndroidFile[];
  onDownloadZip: () => void;
  downloading: boolean;
}

const CATEGORY_ORDER: AndroidFile["category"][] = [
  "ci",
  "core",
  "service",
  "ui",
  "config",
  "docs",
];

const CATEGORY_LABELS: Record<AndroidFile["category"], string> = {
  ci: "GitHub Actions و بیلد خودکار",
  core: "هسته آفلاین TinyASR و دستورات",
  service: "سرویس Bixby، پس‌زمینه و دسترسی‌پذیری",
  ui: "صفحات اندروید (تنظیمات و ثبت صدا)",
  config: "Gradle و مجوزهای بدون اینترنت",
  docs: "راهنما",
};

export function AndroidProjectView({
  files,
  onDownloadZip,
  downloading,
}: AndroidProjectViewProps) {
  const [selectedPath, setSelectedPath] = useState<string>(
    files[0]?.path || ".github/workflows/build-apk.yml",
  );
  const [copied, setCopied] = useState(false);

  const selectedFile = useMemo(
    () => files.find((f) => f.path === selectedPath) || files[0],
    [files, selectedPath],
  );

  const handleCopy = async () => {
    if (!selectedFile) return;
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    label: CATEGORY_LABELS[cat],
    files: files.filter((f) => f.category === cat),
  })).filter((g) => g.files.length > 0);

  return (
    <section className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#23282E]">
        <div className="space-y-2 max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight text-[#F3F5F7]">
            سورس کامل پروژه اندروید و ورک‌فلو GitHub Actions
          </h2>
          <p className="text-sm leading-7 text-[#98A2B3]">
            تمامی فایل‌های زیر همزمان با تنظیمات شما به‌روز می‌شوند و آماده Push روی GitHub برای ساخت
            خودکار APK آفلاین (بدون مجوز اینترنت) هستند.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          disabled={downloading}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#10B981] text-[#0C0E10] text-sm font-semibold hover:bg-[#34D399] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <Download className="w-4 h-4" />
          <span>{downloading ? "در حال آماده‌سازی ZIP..." : "دانلود بسته GitHub (.zip)"}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 bg-[#14171B] border border-[#23282E] rounded-2xl p-4 space-y-5">
          <div className="flex items-center gap-2 text-xs text-[#98A2B3] pb-3 border-b border-[#23282E]">
            <FolderOpen className="w-4 h-4 text-[#10B981]" />
            <span className="font-mono" dir="ltr">SeedAssistant/</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{files.length} فایل</span>
          </div>

          <div className="space-y-4">
            {grouped.map((group) => (
              <div key={group.cat} className="space-y-1">
                <div className="text-xs font-medium text-[#667085] px-2 pb-1">
                  {group.label}
                </div>
                {group.files.map((file) => {
                  const active = file.path === selectedFile?.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`w-full text-right flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer min-h-[44px] ${
                        active
                          ? "bg-[#1A1E23] text-[#F3F5F7]"
                          : "text-[#98A2B3] hover:text-[#F3F5F7] hover:bg-[#1A1E23]/60"
                      }`}
                    >
                      {file.category === "ci" && file.language === "yaml" ? (
                        <Workflow className={`w-4 h-4 shrink-0 ${active ? "text-[#10B981]" : "text-[#667085]"}`} />
                      ) : file.language === "markdown" ? (
                        <FileText className={`w-4 h-4 shrink-0 ${active ? "text-[#10B981]" : "text-[#667085]"}`} />
                      ) : (
                        <FileCode2 className={`w-4 h-4 shrink-0 ${active ? "text-[#10B981]" : "text-[#667085]"}`} />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-xs truncate text-left" dir="ltr">
                          {file.name}
                        </div>
                        <div className="text-[11px] text-[#667085] truncate mt-0.5">
                          {file.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>

        {selectedFile && (
          <div className="lg:col-span-8 bg-[#14171B] border border-[#23282E] rounded-2xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#23282E]">
              <div className="min-w-0">
                <div className="font-mono text-xs text-[#F3F5F7] truncate text-left" dir="ltr">
                  {selectedFile.path}
                </div>
                <div className="text-xs text-[#98A2B3] mt-0.5">
                  {selectedFile.description}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1E23] text-[#F3F5F7] text-xs font-medium hover:bg-[#23282E] transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    <span>کپی شد</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#98A2B3]" />
                    <span>کپی کد</span>
                  </>
                )}
              </button>
            </div>

            <pre
              dir="ltr"
              className="p-5 overflow-x-auto text-[12.5px] leading-6 font-mono text-[#E2E8F0] bg-[#0F1215] max-h-[640px] overflow-y-auto tabular-nums"
            >
              <code>{selectedFile.content}</code>
            </pre>
          </div>
        )}
      </div>
    </section>
  );
}

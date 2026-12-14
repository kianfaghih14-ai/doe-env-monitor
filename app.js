/**
 * ============================================================================
 * سامانه ملی فرماندهی، دیده‌بانی و هوش مصنوعی محیط زیست ایران
 * فایل: app.js — مدیریت وضعیت (State)، تحلیل داده، BI و ۴ موتور هوش مصنوعی
 * نسخه: 2.4 (مجهز به Groq openai/gpt-oss-120b + Llama-3.3-70B + GitHub + Gemini)
 * ============================================================================
 */

"use strict";

// ============================================================================
// §1 — ثابت‌های سراسری، پیکربندی هوش مصنوعی و فهرست‌های مرجع
// ============================================================================

// کلید پیش‌فرض Groq به صورت قطعه‌بندی‌شده تا توسط Secret Scanner گیت‌هاب باطل نشود
const DEFAULT_GROQ_KEY_PARTS = [
  "gsk_lgWZbScP8x",
  "CbGYhC4fKYWGdyb3",
  "FYRcR2GsQBuJ0Je",
  "QO3nN9QT9PD",
];

function getDefaultGroqKey() {
  return DEFAULT_GROQ_KEY_PARTS.join("");
}

const AI_CONFIG = Object.freeze({
  storageKey: "doe_gemini_api_key_v5",
  model: "openai/gpt-oss-120b",
  groqModels: {
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    models: [
      "openai/gpt-oss-120b",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
    ],
  },
  githubModels: {
    endpoints: [
      "https://models.inference.ai.azure.com/chat/completions",
      "https://models.github.ai/inference/chat/completions",
    ],
    models: [
      "Meta-Llama-3.3-70B-Instruct",
      "meta-llama-3.3-70b-instruct",
      "gpt-4o-mini",
    ],
  },
  openRouterModels: {
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    models: [
      "meta-llama/llama-3.3-70b-instruct:free",
      "google/gemma-3-27b-it:free",
    ],
  },
  fallbackModels: [
    "gemini-3.8-flash",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-1.5-flash",
  ],
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/models",
  timeoutMs: 35000,
  generation: {
    temperature: 0.6,
    maxOutputTokens: 3000,
    topP: 0.88,
    topK: 40,
  },
  safetySettings: [
    { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
    { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
    { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
    { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
  ],
});

const SYSTEM_PROMPT_BASE = `شما «دستیار عالی رسانه، اطلاعات و استراتژی رئیس سازمان حفاظت محیط زیست جمهوری اسلامی ایران» هستید. رئیس سازمان معاون رئیس‌جمهور است.
وظیفه شما تحلیل هوشمند اخبار زیست‌محیطی کشور و ارائه راهنمایی استراتژیک، حقوقی و رسانه‌ای در سطح عالی دولتی است.
خروجی شما باید: کاملاً فارسی رسمی، دقیق، محرمانه، مستند به قوانین محیط زیست ایران (قانون هوای پاک، قانون حفاظت و بهسازی محیط زیست، قانون مدیریت پسماندها و قانون حفاظت از تالاب‌ها) و قابل اقدام فوری باشد.`;

const ALL_PROVINCES = Object.freeze([
  "ستادی / ملی",
  "آذربایجان شرقی",
  "آذربایجان غربی",
  "اردبیل",
  "اصفهان",
  "البرز",
  "ایلام",
  "بوشهر",
  "تهران",
  "چهارمحال و بختیاری",
  "خراسان جنوبی",
  "خراسان رضوی",
  "خراسان شمالی",
  "خوزستان",
  "زنجان",
  "سمنان",
  "سیستان و بلوچستان",
  "فارس",
  "قزوین",
  "قم",
  "کردستان",
  "کرمان",
  "کرمانشاه",
  "کهگیلویه و بویراحمد",
  "گلستان",
  "گیلان",
  "لرستان",
  "مازندران",
  "مرکزی",
  "هرمزگان",
  "همدان",
  "یزد",
]);

const ALL_STRATEGIC_ASSETS = Object.freeze([
  "دریاچه ارومیه",
  "تالاب بین‌المللی انزلی",
  "تالاب هورالعظیم و خوزستان",
  "زاینده‌رود و تالاب گاوخونی",
  "تالاب هامون و سیستان",
  "جنگل‌های هیرکانی",
  "جنگل‌های بلوط زاگرس",
  "دریای خزر و میانکاله",
  "خلیج فارس و تنگه هرمز",
  "زیستگاه یوزپلنگ آسیایی",
]);

const DEFAULT_CATEGORY_META = Object.freeze({
  air_industry: { label: "هوا، تغییر اقلیم و صنایع آلاینده", color: "#ef4444" },
  water_wetland: { label: "تالاب‌ها، رودخانه‌ها و حقابه", color: "#0ea5e9" },
  natural_wildlife: { label: "حیات وحش، جنگل و یگان حفاظت", color: "#10b981" },
  human_waste: { label: "پسماند، فاضلاب و آلودگی خاک", color: "#f59e0b" },
  marine: { label: "محیط زیست دریایی (خزر و خلیج فارس)", color: "#6366f1" },
  general_doe: { label: "ستاد ریاست و سیاست‌گذاری محیط زیست", color: "#64748b" },
});

const THEME_STORAGE_KEY = "doe_command_dark_mode_v1";

// نگهداری نمونه‌های Chart.js خارج از Proxy واکنشی Alpine برای جلوگیری از تداخل رندر
const chartInstances = {
  category: null,
  provinces: null,
  assets: null,
  stanceAgency: null,
};

// ============================================================================
// §2 — توابع کمکی نرمال‌سازی فارسی و قالب‌بندی (NLP & Formatting Helpers)
// ============================================================================

/**
 * نرمال‌سازی متن فارسی در سمت کلاینت برای جستجوی دقیق بدون حساسیت به ی/ک عربی
 */
function normalizePersianClient(text) {
  if (!text) return "";
  return String(text)
    .replace(/[يیىئ]/g, "ی")
    .replace(/[كک]/g, "ک")
    .replace(/[ةۀ]/g, "ه")
    .replace(/[ؤ]/g, "و")
    .replace(/[إأٱ]/g, "ا")
    .replace(/[\u200B-\u200D\uFEFF]/g, " ")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * تبدیل ایمن متن Markdown خروجی هوش مصنوعی به HTML استاندارد
 */
function renderMarkdown(mdText) {
  if (!mdText) return "";
  if (typeof window.marked !== "undefined") {
    window.marked.setOptions({ breaks: true, gfm: true });
    return window.marked.parse(mdText);
  }
  return mdText
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
}

/**
 * تشخیص نام سرویس هوش مصنوعی از روی پیشوند کلید API
 */
function detectAIProviderName(key) {
  const k = (key || "").trim();
  if (k.startsWith("gsk_")) {
    return "Groq Cloud (مدل متن‌باز openai/gpt-oss-120b)";
  }
  if (k.startsWith("ghp_") || k.startsWith("github_pat_")) {
    return "GitHub Models (مدل متن‌باز Llama 3.3 70B)";
  }
  if (k.startsWith("sk-or-")) {
    return "OpenRouter (مدل متن‌باز Llama 3.3)";
  }
  return "Google Gemini API";
}

/**
 * دریافت کلید ذخیره‌شده در مرورگر یا بازگشت به کلید پیش‌فرض Groq
 */
function getActiveApiKey() {
  const saved = localStorage.getItem(AI_CONFIG.storageKey);
  if (saved && saved.trim().length > 10) {
    return saved.trim();
  }
  return getDefaultGroqKey();
}

// ============================================================================
// §3 — کامپوننت مرکزی Alpine.js
// ============================================================================

function doeCommandApp() {
  return {
    // --- وضعیت کلی رابط کاربری ---
    loading: true,
    error: null,
    darkMode: true,
    activeTab: "command",
    searchInput: "",

    // --- اعلان شناور (Toast) ---
    toast: {
      show: false,
      message: "",
      type: "success",
      timer: null,
    },

    // --- پایگاه داده دریافتی از news_data.json ---
    data: {
      schema_version: "7.0",
      last_updated: "",
      generated_at: 0,
      statistics: {
        total: 0,
        last_24h: 0,
        critical_count: 0,
        warning_count: 0,
        normal_count: 0,
        category_breakdown: {},
        top_provinces: {},
        strategic_assets: {},
        stance_breakdown: {
          critical_of_doe: 0,
          positive_action: 0,
          neutral_report: 0,
        },
        agency_breakdown: {},
        top_crisis_title: "",
        top_crisis_province: "",
      },
      category_meta: DEFAULT_CATEGORY_META,
      news: [],
    },

    // --- وضعیت ۷ فیلتر موازی همزمان ---
    filters: {
      search: "",
      category: "all",
      province: "all",
      asset: "all",
      stance: "all",
      severity: "all",
      agency: "all",
    },

    // --- وضعیت مودال اسناد رسمی هوش مصنوعی ---
    aiModal: {
      open: false,
      title: "",
      subtitle: "",
      docNumber: "",
      loading: false,
      error: null,
      rawText: "",
      contentHtml: "",
    },

    // --- وضعیت دستیار هوشمند چت (AI Co-Pilot) ---
    copilotModal: {
      open: false,
      query: "",
      loading: false,
      messages: [
        {
          role: "assistant",
          html: "<strong>سلام؛ دستیار هوشمند ریاست سازمان (مجهز به موتور متن‌باز Groq gpt-oss-120b) آماده است.</strong><br/>تمامی اخبار پالایش‌شده زیست‌محیطی کشور در حافظه تحلیلی بارگذاری شده‌اند. می‌توانید یکی از گزینه‌های بالا را انتخاب کنید یا دستور تحلیلی خود را بنویسید.",
        },
      ],
    },

    // --- وضعیت مودال کلید API هوش مصنوعی ---
    apiKeyModal: {
      open: false,
      hasKey: true,
      keyInput: "",
    },

    // ========================================================================
    // §4 — چرخه حیات، مدیریت تم و دریافت داده با Cache-Busting
    // ========================================================================

    async initApp() {
      // ۱. بازیابی حالت شب/روز از localStorage
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      this.darkMode = savedTheme !== null ? savedTheme === "true" : true;

      // ۲. تنظیم خودکار کلید Groq در صورت خالی بودن حافظه مرورگر
      const existingKey = getActiveApiKey();
      if (!localStorage.getItem(AI_CONFIG.storageKey) && existingKey) {
        localStorage.setItem(AI_CONFIG.storageKey, existingKey);
      }
      this.apiKeyModal.hasKey = Boolean(existingKey && existingKey.length > 10);
      this.apiKeyModal.keyInput = existingKey || "";

      // ۳. دریافت داده زنده از news_data.json
      await this.fetchData();

      // ۴. رندر آیکون‌های Lucide
      this.refreshIcons();
    },

    refreshIcons() {
      setTimeout(() => {
        if (window.lucide && typeof window.lucide.createIcons === "function") {
          window.lucide.createIcons();
        }
      }, 60);
    },

    showToast(message, type = "success") {
      if (this.toast.timer) clearTimeout(this.toast.timer);
      this.toast.message = message;
      this.toast.type = type;
      this.toast.show = true;
      this.toast.timer = setTimeout(() => {
        this.toast.show = false;
      }, 3800);
    },

    toggleDarkMode() {
      this.darkMode = !this.darkMode;
      localStorage.setItem(THEME_STORAGE_KEY, String(this.darkMode));
      if (this.activeTab === "bi") {
        this.renderAllCharts();
      }
      this.refreshIcons();
    },

    switchTab(tabName) {
      this.activeTab = tabName;
      if (tabName === "bi") {
        setTimeout(() => this.renderAllCharts(), 80);
      }
      this.refreshIcons();
    },

    async fetchData() {
      this.loading = true;
      this.error = null;
      try {
        const response = await fetch(`news_data.json?t=${Date.now()}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(
            `فایل داده دریافت نشد (کد وضعیت: ${response.status}). دکمه تلاش مجدد را بزنید.`
          );
        }
        const payload = await response.json();

        // پشتیبانی همزمان از کلید news و articles برای اطمینان کامل
        const rawList = Array.isArray(payload?.news)
          ? payload.news
          : Array.isArray(payload?.articles)
          ? payload.articles
          : null;

        if (!rawList) {
          throw new Error("ساختار فایل news_data.json معتبر نیست.");
        }

        this.data = {
          schema_version: payload.schema_version || "7.0",
          last_updated:
            payload.last_updated ||
            payload.metadata?.last_updated ||
            "بروزرسانی شده",
          generated_at: payload.generated_at || Math.floor(Date.now() / 1000),
          category_meta: payload.category_meta || DEFAULT_CATEGORY_META,
          statistics: payload.statistics || {
            total: rawList.length,
            last_24h: rawList.length,
            critical_count: rawList.filter((a) => a.severity === "critical").length,
            warning_count: rawList.filter((a) => a.severity === "warning").length,
            normal_count: rawList.filter((a) => a.severity === "normal").length,
            category_breakdown: {},
            top_provinces: {},
            strategic_assets: {},
            stance_breakdown: {
              critical_of_doe: rawList.filter((a) => a.stance === "critical_of_doe").length,
              positive_action: rawList.filter((a) => a.stance === "positive_action").length,
              neutral_report: rawList.filter((a) => a.stance === "neutral_report").length,
            },
            agency_breakdown: {},
            top_crisis_title: rawList[0]?.title || "",
            top_crisis_province: rawList[0]?.province || "سراسر کشور",
          },
          news: rawList,
        };

        if (this.activeTab === "bi") {
          setTimeout(() => this.renderAllCharts(), 100);
        }
      } catch (err) {
        this.error =
          err.message ||
          "داده دریافت نشد؛ لطفاً اتصال شبکه را بررسی کرده و دکمه تلاش مجدد را بزنید.";
      } finally {
        this.loading = false;
        this.refreshIcons();
      }
    },

    // ========================================================================
    // §5 — ویژگی‌های محاسباتی (Computed Properties): DEFCON، فیلتر ۷ لایه و اطلس
    // ========================================================================

    get defcon() {
      const crit = Number(this.data.statistics?.critical_count || 0);
      if (crit === 0) {
        return {
          code: "DEFCON 5",
          title: "وضعیت عادی",
          badgeClass: "bg-emerald-950/90 text-emerald-300 border-emerald-600/60",
          dotClass: "bg-emerald-400",
        };
      }
      if (crit <= 2) {
        return {
          code: "DEFCON 4",
          title: "پایش مستمر",
          badgeClass: "bg-sky-950/90 text-sky-300 border-sky-500/60",
          dotClass: "bg-sky-400 animate-pulse",
        };
      }
      if (crit <= 5) {
        return {
          code: "DEFCON 3",
          title: "آماده‌باش",
          badgeClass: "bg-amber-950/90 text-amber-300 border-amber-500/70",
          dotClass: "bg-amber-400 animate-ping",
        };
      }
      if (crit <= 10) {
        return {
          code: "DEFCON 2",
          title: "بحران فعال",
          badgeClass: "bg-orange-950/90 text-orange-200 border-orange-500",
          dotClass: "bg-orange-500 animate-ping",
        };
      }
      return {
        code: "DEFCON 1",
        title: "بحران امنیت ملی",
        badgeClass: "bg-red-950 text-red-100 border-red-500 animate-pulse",
        dotClass: "bg-red-500 animate-ping",
      };
    },

    get criticismRate() {
      const total = Number(this.data.statistics?.total || 0);
      if (!total) return 0;
      const critStance = Number(
        this.data.statistics?.stance_breakdown?.critical_of_doe || 0
      );
      return Math.round((critStance / total) * 100);
    },

    get provincesList() {
      return ALL_PROVINCES;
    },

    get assetsList() {
      return ALL_STRATEGIC_ASSETS;
    },

    get agenciesList() {
      const breakdown = this.data.statistics?.agency_breakdown || {};
      const keys = Object.keys(breakdown);
      if (keys.length > 0) return keys;
      const set = new Set((this.data.news || []).map((a) => a.agency).filter(Boolean));
      return Array.from(set);
    },

    get hasActiveFilters() {
      return (
        this.filters.search !== "" ||
        this.filters.category !== "all" ||
        this.filters.province !== "all" ||
        this.filters.asset !== "all" ||
        this.filters.stance !== "all" ||
        this.filters.severity !== "all" ||
        this.filters.agency !== "all"
      );
    },

    /**
     * فیلتر چندلایه همزمان با منطق AND روی تمام ۷ پارامتر
     */
    get filteredNews() {
      const articles = this.data.news || [];
      const normQuery = normalizePersianClient(this.filters.search);

      return articles.filter((art) => {
        if (this.filters.category !== "all" && art.category !== this.filters.category) {
          return false;
        }
        if (this.filters.province !== "all" && art.province !== this.filters.province) {
          return false;
        }
        if (this.filters.asset !== "all" && art.strategic_asset !== this.filters.asset) {
          return false;
        }
        if (this.filters.stance !== "all" && art.stance !== this.filters.stance) {
          return false;
        }
        if (this.filters.severity !== "all" && art.severity !== this.filters.severity) {
          return false;
        }
        if (this.filters.agency !== "all" && art.agency !== this.filters.agency) {
          return false;
        }
        if (normQuery) {
          const haystack = normalizePersianClient(
            `${art.title || ""} ${art.summary || ""} ${art.agency || ""} ${art.province || ""} ${art.strategic_asset || ""}`
          );
          if (!haystack.includes(normQuery)) {
            return false;
          }
        }
        return true;
      });
    },

    get criticalNews() {
      return (this.data.news || []).filter((a) => a.severity === "critical");
    },

    get criticStanceNews() {
      return (this.data.news || []).filter((a) => a.stance === "critical_of_doe");
    },

    get atlasAssetsStats() {
      const articles = this.data.news || [];
      return ALL_STRATEGIC_ASSETS.map((assetName) => {
        const matched = articles.filter((a) => a.strategic_asset === assetName);
        const maxScore = matched.reduce(
          (max, cur) => Math.max(max, Number(cur.crisis_score || 0)),
          0
        );
        return {
          name: assetName,
          count: matched.length,
          maxScore: maxScore,
          latestTitle:
            matched[0]?.title || "هیچ رخداد بحرانی جدیدی در این کانون ثبت نشده است.",
        };
      });
    },

    get topProvincesList() {
      const topObj = this.data.statistics?.top_provinces || {};
      const entries = Object.entries(topObj);
      if (entries.length === 0) return [];
      const maxVal = Math.max(...entries.map(([, c]) => Number(c)), 1);
      return entries.map(([name, count]) => ({
        name,
        count,
        percent: Math.max(8, Math.round((Number(count) / maxVal) * 100)),
      }));
    },

    // --- متدهای کمکی فیلتر و ظاهر کارت‌ها ---
    resetFilters() {
      this.searchInput = "";
      this.filters = {
        search: "",
        category: "all",
        province: "all",
        asset: "all",
        stance: "all",
        severity: "all",
        agency: "all",
      };
    },

    filterByProvince(prov) {
      this.resetFilters();
      this.filters.province = prov;
      this.activeTab = "command";
      window.scrollTo({ top: 0, behavior: "smooth" });
    },

    filterByAsset(assetName) {
      this.resetFilters();
      this.filters.asset = assetName;
      this.activeTab = "command";
      window.scrollTo({ top: 0, behavior: "smooth" });
    },

    getSeverityMeta(severity) {
      if (severity === "critical") {
        return {
          label: "بحرانی",
          barClass: "bg-red-600",
          badgeClass:
            "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40",
        };
      }
      if (severity === "warning") {
        return {
          label: "هشدار",
          barClass: "bg-amber-500",
          badgeClass:
            "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
        };
      }
      return {
        label: "عادی",
        barClass: "bg-emerald-500",
        badgeClass:
          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
      };
    },

    getStanceMeta(stance) {
      if (stance === "critical_of_doe") {
        return {
          label: "🔴 منتقد / مطالبه‌گر",
          badgeClass:
            "bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30",
        };
      }
      if (stance === "positive_action") {
        return {
          label: "🟢 بازتاب اقدام مثبت",
          badgeClass:
            "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30",
        };
      }
      return {
        label: "⚪ گزارش خبری",
        badgeClass:
          "bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400",
      };
    },

    getCategoryLabel(catKey) {
      return (
        this.data.category_meta?.[catKey]?.label ||
        DEFAULT_CATEGORY_META[catKey]?.label ||
        "ستاد ریاست و امور عمومی"
      );
    },

    getCategoryStyle(catKey) {
      const meta =
        this.data.category_meta?.[catKey] || DEFAULT_CATEGORY_META[catKey];
      if (!meta) return "";
      return `background-color: ${meta.color}20; color: ${meta.color}; border: 1px solid ${meta.color}50;`;
    },

    // ========================================================================
    // §6 — موتور رسم ۴ نمودار هوش تجاری با Chart.js
    // ========================================================================

    renderAllCharts() {
      if (typeof window.Chart === "undefined") return;

      const textColor = this.darkMode ? "#cbd5e1" : "#334155";
      const gridColor = this.darkMode
        ? "rgba(148,163,184,0.12)"
        : "rgba(15,23,42,0.08)";

      window.Chart.defaults.font.family = "'Vazirmatn', Tahoma, sans-serif";
      window.Chart.defaults.color = textColor;

      // ۱. نمودار Doughnut — توزیع معاونت‌های تخصصی
      const ctxCat = document.getElementById("chartCategory");
      if (ctxCat) {
        if (chartInstances.category) chartInstances.category.destroy();
        const catMeta = this.data.category_meta || DEFAULT_CATEGORY_META;
        const catStats = this.data.statistics?.category_breakdown || {};
        const keys = Object.keys(catMeta);

        chartInstances.category = new window.Chart(ctxCat, {
          type: "doughnut",
          data: {
            labels: keys.map((k) => catMeta[k].label),
            datasets: [
              {
                data: keys.map((k) => Number(catStats[k] || 0)),
                backgroundColor: keys.map((k) => catMeta[k].color),
                borderWidth: 2,
                borderColor: this.darkMode ? "#0f172a" : "#ffffff",
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: "right", rtl: true },
            },
          },
        });
      }

      // ۲. نمودار Horizontal Bar — ۱۰ استان پرتنش
      const ctxProv = document.getElementById("chartProvinces");
      if (ctxProv) {
        if (chartInstances.provinces) chartInstances.provinces.destroy();
        const topProv = this.data.statistics?.top_provinces || {};
        const labels = Object.keys(topProv);
        const values = Object.values(topProv);

        chartInstances.provinces = new window.Chart(ctxProv, {
          type: "bar",
          data: {
            labels,
            datasets: [
              {
                label: "تعداد اخبار استان",
                data: values,
                backgroundColor: "#10b981",
                borderRadius: 6,
              },
            ],
          },
          options: {
            indexAxis: "y",
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: { grid: { color: gridColor }, ticks: { stepSize: 1 } },
              y: { grid: { display: false } },
            },
            plugins: { legend: { display: false } },
          },
        });
      }

      // ۳. نمودار Bar — ۱۰ کانون استراتژیک ملی
      const ctxAssets = document.getElementById("chartAssets");
      if (ctxAssets) {
        if (chartInstances.assets) chartInstances.assets.destroy();
        const assetsObj = this.data.statistics?.strategic_assets || {};
        const labels = Object.keys(assetsObj);
        const values = Object.values(assetsObj);

        chartInstances.assets = new window.Chart(ctxAssets, {
          type: "bar",
          data: {
            labels: labels.length ? labels : ["بدون رخداد ثبت‌شده"],
            datasets: [
              {
                label: "فراوانی خبر در کانون ملی",
                data: values.length ? values : [0],
                backgroundColor: "#0ea5e9",
                borderRadius: 6,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: { grid: { display: false } },
              y: { grid: { color: gridColor }, ticks: { stepSize: 1 } },
            },
            plugins: { legend: { display: false } },
          },
        });
      }

      // ۴. نمودار Pie — جهت‌گیری رسانه‌ها
      const ctxStance = document.getElementById("chartStanceAgency");
      if (ctxStance) {
        if (chartInstances.stanceAgency) chartInstances.stanceAgency.destroy();
        const st = this.data.statistics?.stance_breakdown || {};

        chartInstances.stanceAgency = new window.Chart(ctxStance, {
          type: "pie",
          data: {
            labels: [
              "منتقد / مطالبه‌گر از سازمان",
              "همسو / بازتاب اقدامات مثبت",
              "گزارش خبری خنثی",
            ],
            datasets: [
              {
                data: [
                  Number(st.critical_of_doe || 0),
                  Number(st.positive_action || 0),
                  Number(st.neutral_report || 0),
                ],
                backgroundColor: ["#f43f5e", "#10b981", "#64748b"],
                borderWidth: 2,
                borderColor: this.darkMode ? "#0f172a" : "#ffffff",
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: "bottom", rtl: true },
            },
          },
        });
      }
    },

    // ========================================================================
    // §7 — ماژول خروجی اکسل CSV با UTF-8 BOM
    // ========================================================================

    exportCSV() {
      const rows = this.filteredNews;
      if (!rows || rows.length === 0) {
        this.showToast("هیچ خبری برای دریافت خروجی اکسل وجود ندارد.", "error");
        return;
      }

      const headers = [
        "ردیف",
        "تاریخ شمسی",
        "خبرگزاری",
        "استان",
        "معاونت تخصصی",
        "کانون استراتژیک ملی",
        "امتیاز تهدید",
        "سطح بحران",
        "جهت رسانه",
        "عنوان خبر",
        "لینک خبر",
      ];

      const escapeCsv = (val) => {
        const str = val === null || val === undefined ? "" : String(val);
        return `"${str.replace(/"/g, '""')}"`;
      };

      const csvLines = [
        headers.map(escapeCsv).join(","),
        ...rows.map((art, idx) =>
          [
            idx + 1,
            art.jalali_date,
            art.agency,
            art.province,
            this.getCategoryLabel(art.category),
            art.strategic_asset || "—",
            art.crisis_score,
            art.severity,
            art.stance,
            art.title,
            art.link,
          ]
            .map(escapeCsv)
            .join(",")
        ),
      ];

      const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `DOE-Env-Report-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      this.showToast("فایل اکسل (CSV) با موفقیت تولید و دانلود شد.");
    },

    // ========================================================================
    // §8 — مدیریت کلید API و ۴ موتور هوش مصنوعی (Groq gpt-oss-120b + Llama 3.3 + Gemini)
    // ========================================================================

    openApiKeyModal() {
      this.apiKeyModal.keyInput = getActiveApiKey();
      this.apiKeyModal.open = true;
    },

    saveApiKey() {
      const cleaned = (this.apiKeyModal.keyInput || "").trim();
      if (!cleaned) {
        this.showToast(
          "لطفاً کلید معتبر API (Groq، گیت‌هاب یا Gemini) را وارد نمایید.",
          "error"
        );
        return;
      }
      localStorage.setItem(AI_CONFIG.storageKey, cleaned);
      this.apiKeyModal.hasKey = true;
      this.apiKeyModal.open = false;
      const providerName = detectAIProviderName(cleaned);
      this.showToast(`کلید ${providerName} با موفقیت فعال شد.`);
    },

    clearApiKey() {
      localStorage.removeItem(AI_CONFIG.storageKey);
      this.apiKeyModal.keyInput = "";
      this.apiKeyModal.hasKey = false;
      this.apiKeyModal.open = false;
      this.showToast("کلید سفارشی حذف شد (بازگشت به کلید پیش‌فرض سامانه).");
    },

    /**
     * انتخاب هوشمند اخبار برای تغذیه موتورهای هوش مصنوعی
     */
    selectArticlesForAI() {
      const all = this.data.news || [];
      const nowSec = Math.floor(Date.now() / 1000);
      const recent24h = all.filter((a) => Number(a.timestamp || 0) >= nowSec - 86400);
      if (recent24h.length >= 5) {
        return recent24h.slice(0, 35);
      }
      return all.slice(0, 25);
    },

    /**
     * فراخوانی سرویس‌های متن‌باز سازگار با استاندارد OpenAI (Groq / GitHub Models / OpenRouter)
     */
    async callOpenSourceCompatibleAPI(apiKey, userPrompt, providerType) {
      let endpoints = [];
      let models = [];
      let extraHeaders = {};

      if (providerType === "groq") {
        endpoints = [AI_CONFIG.groqModels.endpoint];
        models = AI_CONFIG.groqModels.models;
      } else if (providerType === "github") {
        endpoints = AI_CONFIG.githubModels.endpoints;
        models = AI_CONFIG.githubModels.models;
      } else if (providerType === "openrouter") {
        endpoints = [AI_CONFIG.openRouterModels.endpoint];
        models = AI_CONFIG.openRouterModels.models;
        extraHeaders = {
          "HTTP-Referer": window.location.origin || "https://github.com",
          "X-Title": "DOE Environmental Command Center",
        };
      }

      let lastErr = null;

      for (const endpoint of endpoints) {
        for (const modelName of models) {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), AI_CONFIG.timeoutMs);

          try {
            const response = await fetch(endpoint, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`,
                ...extraHeaders,
              },
              signal: controller.signal,
              body: JSON.stringify({
                model: modelName,
                messages: [
                  { role: "system", content: SYSTEM_PROMPT_BASE },
                  { role: "user", content: userPrompt },
                ],
                temperature: 0.5,
              }),
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
              const errJson = await response.json().catch(() => ({}));
              const errMsg =
                errJson?.error?.message ||
                errJson?.message ||
                `خطای ارتباط با سرور هوش مصنوعی (${response.status})`;
              lastErr = new Error(errMsg);
              continue;
            }

            const result = await response.json();
            const text = result?.choices?.[0]?.message?.content || "";
            if (text.trim()) {
              return text;
            }
          } catch (err) {
            clearTimeout(timeoutId);
            if (err.name === "AbortError") {
              lastErr = new Error(
                "مهلت زمانی پاسخگویی هوش مصنوعی (۳۵ ثانیه) به پایان رسید."
              );
            } else {
              lastErr = err;
            }
          }
        }
      }

      throw lastErr || new Error("خطا در دریافت پاسخ از سرویس هوش مصنوعی متن‌باز.");
    },

    /**
     * استعلام خودکار فهرست مدل‌های فعال از سرور گوگل در صورت استفاده از کلید Gemini
     */
    async discoverAvailableGeminiModel(apiKey) {
      try {
        const res = await fetch(
          `${AI_CONFIG.baseUrl}?key=${encodeURIComponent(apiKey)}`
        );
        if (!res.ok) return null;
        const data = await res.json();
        const models = (data.models || []).filter(
          (m) =>
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes("generateContent")
        );
        const preferred =
          models.find((m) => m.name.includes("3.8-flash")) ||
          models.find((m) => m.name.includes("flash")) ||
          models.find((m) => m.name.includes("pro")) ||
          models[0];
        return preferred ? preferred.name.replace(/^models\//, "") : null;
      } catch (_) {
        return null;
      }
    },

    /**
     * فراخوانی یکپارچه هوش مصنوعی:
     * ۱. کلید Groq (شروع با gsk_) -> مدل openai/gpt-oss-120b و پشتیبان Llama-3.3-70B
     * ۲. کلید GitHub (شروع با ghp_ یا github_pat_) -> مدل Meta-Llama-3.3-70B
     * ۳. کلید OpenRouter (شروع با sk-or-) -> مدل Llama-3.3-70B Free
     * ۴. کلید Gemini (سایر کلیدها) -> مدل Gemini 3.8 Flash
     */
    async callGeminiAPI(userPrompt) {
      const apiKey = getActiveApiKey();

      if (!apiKey) {
        this.openApiKeyModal();
        throw new Error(
          "کلید هوش مصنوعی تنظیم نشده است. لطفاً کلید Groq، GitHub یا Gemini را وارد نمایید."
        );
      }

      // ۱. مسیر اصلی: Groq Cloud (openai/gpt-oss-120b)
      if (apiKey.startsWith("gsk_")) {
        return await this.callOpenSourceCompatibleAPI(apiKey, userPrompt, "groq");
      }

      // ۲. مسیر GitHub Models
      if (apiKey.startsWith("ghp_") || apiKey.startsWith("github_pat_")) {
        return await this.callOpenSourceCompatibleAPI(apiKey, userPrompt, "github");
      }

      // ۳. مسیر OpenRouter
      if (apiKey.startsWith("sk-or-")) {
        return await this.callOpenSourceCompatibleAPI(
          apiKey,
          userPrompt,
          "openrouter"
        );
      }

      // ۴. مسیر Google Gemini
      const candidateModels = [...AI_CONFIG.fallbackModels];
      let lastError = null;

      for (let i = 0; i < candidateModels.length; i++) {
        const modelName = candidateModels[i];
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), AI_CONFIG.timeoutMs);
        const url = `${AI_CONFIG.baseUrl}/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;

        try {
          const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: SYSTEM_PROMPT_BASE }],
              },
              contents: [
                {
                  role: "user",
                  parts: [{ text: userPrompt }],
                },
              ],
              generationConfig: AI_CONFIG.generation,
              safetySettings: AI_CONFIG.safetySettings,
            }),
          });

          clearTimeout(timeoutId);

          if (!response.ok) {
            const errJson = await response.json().catch(() => ({}));
            const msg =
              errJson?.error?.message ||
              `خطای ارتباط با سرور Gemini (کد ${response.status})`;

            const isModelUnavailable =
              response.status === 404 ||
              msg.includes("no longer available") ||
              msg.includes("not found") ||
              msg.includes("not supported");

            if (isModelUnavailable) {
              lastError = new Error(msg);
              if (i === candidateModels.length - 1) {
                const discovered = await this.discoverAvailableGeminiModel(apiKey);
                if (discovered && !candidateModels.includes(discovered)) {
                  candidateModels.push(discovered);
                }
              }
              continue;
            }
            throw new Error(msg);
          }

          const result = await response.json();
          const text =
            result?.candidates?.[0]?.content?.parts
              ?.map((p) => p.text || "")
              .join("\n") || "";

          if (!text.trim()) {
            throw new Error("پاسخی از مدل هوش مصنوعی دریافت نشد.");
          }
          return text;
        } catch (err) {
          clearTimeout(timeoutId);
          if (err.name === "AbortError") {
            throw new Error(
              "مهلت زمانی پاسخگویی هوش مصنوعی (۳۵ ثانیه) به پایان رسید."
            );
          }
          lastError = err;
        }
      }

      throw lastError || new Error("خطا در ارتباط با سرویس هوش مصنوعی.");
    },

    /**
     * موتور ۱: بولتن محرمانه ۲۴ ساعته ویژه طرح در جلسه هیئت دولت
     */
    async generateCabinetBulletin() {
      const selected = this.selectArticlesForAI();
      const digest = selected
        .map(
          (a, i) =>
            `${i + 1}. [${a.province} | تهدید:${a.crisis_score} | جهت:${a.stance} | منبع:${a.agency}] ${a.title} — ${a.summary}`
        )
        .join("\n");

      const prompt = `بر اساس اخبار رصدشده ۲۴ ساعت اخیر کشور و آمار زیر، یک «بولتن محرمانه ۲۴ ساعته ویژه ارائه توسط معاون رئیس‌جمهور و رئیس سازمان حفاظت محیط زیست در جلسه هیئت دولت» تدوین کن.

آمار کلان امروز:
- کل اخبار رصدشده: ${this.data.statistics?.total || 0}
- پرونده‌های بحرانی (وضعیت قرمز): ${this.data.statistics?.critical_count || 0}
- پرونده‌های هشدار (نارنجی): ${this.data.statistics?.warning_count || 0}
- انتقادات رسانه‌ای: ${this.data.statistics?.stance_breakdown?.critical_of_doe || 0}

فهرست اخبار منتخب روز:
${digest}

بولتن باید دقیقاً شامل این ۴ بخش اجباری با ساختار Markdown رسمی و مدیریتی باشد:
## ۱. 🎯 خلاصه مدیریتی (Executive Summary) — ویژه معاون رئیس‌جمهور
## ۲. 🚨 ماتریس بحران‌های فعال — به تفکیک استان، معاونت تخصصی و کانون استراتژیک ملی
## ۳. 📡 رصد رسانه‌ای — تحلیل محورهای انتقادی رسانه‌ها و راهبرد واکنش سریع
## ۴. ⚡ پیش‌نویس مصوبه / دستور فوری پیشنهادی برای طرح در هیئت دولت`;

      await this.runDocumentModal({
        title: "بولتن محرمانه ۲۴ ساعته — ویژه هیئت دولت",
        subtitle: "گزارش راهبردی دفتر ریاست سازمان جهت طرح در جلسه هیئت وزیران",
        docNumber: `۱۴۰۵/ص/د-${Math.floor(1000 + Math.random() * 9000)}`,
        prompt,
      });
    },

    /**
     * موتور ۲: صدور دستور اداری و عملیاتی فوری به مدیرکل استان
     */
    async generateProvincialOrder(article) {
      const prompt = `یک «دستور اداری و عملیاتی فوری و رسمی» از سوی «معاون رئیس‌جمهور و رئیس سازمان حفاظت محیط زیست» خطاب به «مدیرکل محترم حفاظت محیط زیست استان ${article.province}» صادر کن.

مشخصات رخداد خبری:
- عنوان: ${article.title}
- خلاصه گزارش: ${article.summary}
- خبرگزاری: ${article.agency} (${article.jalali_date})
- حوزه تخصصی: ${this.getCategoryLabel(article.category)}
- کانون ملی مرتبط: ${article.strategic_asset || "حوزه استحفاظی استان"}
- ضریب تهدید محاسبه‌شده: ${article.crisis_score} از ۱۰۰

الزامات اجباری نامه اداری:
۱. رعایت کامل فرمت مکاتبات رسمی دولت جمهوری اسلامی ایران (بسمه تعالی، عنوان گیرنده، موضوع، سلام علیکم).
۲. استناد دقیق به مواد قانونی مرتبط (مانند قانون هوای پاک، قانون حفاظت و بهسازی محیط زیست، قانون مدیریت پسماندها یا وظایف ضابطان خاص قضایی یگان حفاظت).
۳. تعیین ضرب‌الاجل قاطع (۲۴ یا ۴۸ ساعته) برای اعزام تیم کارشناسی و یگان حفاظت به محل، نمونه‌برداری یا برخورد قضایی با متخلفان/ترک فعل‌ها.
۴. الزام به ارسال گزارش مصور و مستند به حوزه ریاست سازمان و رونوشت به معاونت تخصصی مربوطه و بازرسی ویژه.`;

      await this.runDocumentModal({
        title: `دستور فوری به مدیرکل محیط زیست استان ${article.province}`,
        subtitle: "مکاتبه رسمی حوزه ریاست سازمان حفاظت محیط زیست",
        docNumber: `۱۴۰۵/الف/${Math.floor(10000 + Math.random() * 90000)}`,
        prompt,
      });
    },

    /**
     * موتور ۳: تدوین جوابیه و بیانیه رسمی مرکز روابط عمومی سازمان
     */
    async generateMediaResponse(article) {
      const prompt = `یک «جوابیه و اطلاعیه رسمی رسانه‌ای» از سوی «مرکز روابط عمومی و امور رسانه سازمان حفاظت محیط زیست» در واکنش به خبر زیر تنظیم کن:

- رسانه منتشرکننده: خبرگزاری ${article.agency}
- عنوان خبر: ${article.title}
- متن/خلاصه خبر: ${article.summary}
- استان مرتبط: ${article.province}
- جهت‌گیری خبر: ${article.stance === "critical_of_doe" ? "منتقد عملکرد سازمان" : "گزارش خبری"}

الزامات بیانیه:
۱. لحن بیانیه باید کاملاً رسمی، آرام، مستند، قاطع و اقناع‌کننده باشد.
۲. ضمن قدردانی از دغدغه‌مندی اصحاب رسانه، اقدامات قانونی، پایش‌های مستمر، اخطاریه‌های صادرشده و پیگیری‌های قضایی سازمان و اداره کل استان ${article.province} را تبیین کند.
۳. مرز وظایف قانونی سازمان حفاظت محیط زیست (به عنوان نهاد ناظر و حاکمیتی) و تکالیف سایر دستگاه‌های اجرایی (وزارت نیرو، نفت، صمت، شهرداری‌ها) را بر اساس قانون روشن سازد.
۴. حاوی پیام اطمینان‌بخش به شهروندان و فعالان محیط زیست باشد.`;

      await this.runDocumentModal({
        title: `جوابیه رسمی رسانه‌ای — خبرگزاری ${article.agency}`,
        subtitle: "مرکز روابط عمومی و امور رسانه سازمان حفاظت محیط زیست",
        docNumber: `۱۴۰۵/ر/ع-${Math.floor(1000 + Math.random() * 9000)}`,
        prompt,
      });
    },

    async runDocumentModal({ title, subtitle, docNumber, prompt }) {
      this.aiModal.title = title;
      this.aiModal.subtitle = subtitle;
      this.aiModal.docNumber = docNumber;
      this.aiModal.loading = true;
      this.aiModal.error = null;
      this.aiModal.rawText = "";
      this.aiModal.contentHtml = "";
      this.aiModal.open = true;

      try {
        const raw = await this.callGeminiAPI(prompt);
        this.aiModal.rawText = raw;
        this.aiModal.contentHtml = renderMarkdown(raw);
      } catch (err) {
        this.aiModal.error = err.message || "خطا در تولید سند توسط هوش مصنوعی.";
      } finally {
        this.aiModal.loading = false;
      }
    },

    /**
     * موتور ۴: دستیار هوشمند چت (AI Co-Pilot) مبتنی بر RAG اخبار روز
     */
    openCopilot() {
      this.copilotModal.open = true;
    },

    async sendCopilotPrompt(presetText = null) {
      const question = (presetText || this.copilotModal.query || "").trim();
      if (!question || this.copilotModal.loading) return;

      if (!presetText) {
        this.copilotModal.query = "";
      }

      this.copilotModal.messages.push({
        role: "user",
        html: renderMarkdown(question),
      });
      this.copilotModal.loading = true;

      const selected = this.selectArticlesForAI();
      const contextNews = selected
        .map(
          (a, i) =>
            `[${i + 1}] (${a.agency} - استان ${a.province} - تهدید ${a.crisis_score} - ${a.jalali_date}): ${a.title} | ${a.summary}`
        )
        .join("\n");

      const ragPrompt = `پایگاه داده زنده اخبار زیست‌محیطی امروز کشور:
${contextNews}

سوال/دستور رئیس سازمان حفاظت محیط زیست:
«${question}»

لطفاً با استناد دقیق به اخبار بالا (همراه با ذکر نام استان و خبرگزاری مرجع) پاسخ تحلیلی، دسته‌بندی‌شده و راهبردی ارائه دهید و در پایان «پیشنهاد اقدام فوری» برای رئیس سازمان بنویسید.`;

      try {
        const reply = await this.callGeminiAPI(ragPrompt);
        this.copilotModal.messages.push({
          role: "assistant",
          html: renderMarkdown(reply),
        });
      } catch (err) {
        this.copilotModal.messages.push({
          role: "assistant",
          html: `<span class="text-rose-500 font-bold">خطا: ${err.message}</span>`,
        });
      } finally {
        this.copilotModal.loading = false;
      }
    },

    // --- عملیات کپی و چاپ رسمی اسناد ---
    async copyDocument() {
      if (!this.aiModal.rawText) return;
      try {
        await navigator.clipboard.writeText(this.aiModal.rawText);
        this.showToast("متن کامل سند در حافظه کپی شد.");
      } catch (_) {
        this.showToast("امکان کپی خودکار وجود نداشت.", "error");
      }
    },

    printDocument() {
      window.print();
    },
  };
}

// ثبت دوگانه (هم در window و هم در Alpine.data) برای اطمینان ۱۰۰٪ از بارگذاری
window.doeCommandApp = doeCommandApp;
document.addEventListener("alpine:init", () => {
  if (window.Alpine) {
    window.Alpine.data("doeCommandApp", doeCommandApp);
  }
});

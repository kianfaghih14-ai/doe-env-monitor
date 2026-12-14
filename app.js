/**
 * سامانه ملی فرماندهی و رصد هوشمند محیط زیست ایران
 * نگارش: 2.1 (موتور چندگانه هوش مصنوعی متن‌باز: GitHub Models / Groq Llama 3.3 / Gemini)
 * پایشگر برخط رویدادها، تحلیل کلان‌داده، نمودارهای BI و تدوین اسناد حاکمیتی
 */

document.addEventListener('alpine:init', () => {
    Alpine.data('commandCenter', () => ({
        // ==========================================
        // ۱. داده‌ها و وضعیت‌های کلان سامانه
        // ==========================================
        news: [],
        filteredNews: [],
        kpis: {
            critical_count: 0,
            warning_count: 0,
            last_24h_count: 0,
            criticism_rate: 0,
            top_crisis_province: 'نامشخص',
            top_crisis_title: 'موردی ثبت نشده است',
            defcon_level: 4,
            defcon_label: 'عادی',
            defcon_color: 'bg-emerald-500'
        },
        metadata: {
            last_updated: '',
            total_scanned: 0,
            total_accepted: 0,
            schema_version: '7.0'
        },

        // ناوبری و تب‌های مدیریتی
        activeTab: 'command', // مقادیر: 'command', 'bi', 'atlas', 'redroom'
        loading: true,
        error: null,

        // لایه فیلترهای هفت‌گانه
        searchQuery: '',
        selectedCategory: 'all',
        selectedProvince: 'all',
        selectedAsset: 'all',
        selectedStance: 'all',
        selectedSeverity: 'all',
        selectedAgency: 'all',

        // تم تاریک / روشن
        darkMode: localStorage.getItem('doe_dark_mode') === 'true',

        // متغیرهای هوش مصنوعی
        apiKey: localStorage.getItem('doe_ai_api_key_v2') || localStorage.getItem('doe_gemini_api_key_v5') || '',
        aiProviderName: 'تشخیص خودکار',
        aiModalOpen: false,
        copilotModalOpen: false,
        keyModalOpen: false,
        aiLoading: false,
        aiResult: '',
        aiDocMeta: {
            title: '',
            docNumber: '',
            date: '',
            classification: 'محرمانه - فوری',
            targetProvince: '',
            targetNewsTitle: ''
        },
        copilotPrompt: '',

        // متغیرهای نگه‌دارنده نمودارهای Chart.js
        charts: {
            category: null,
            province: null,
            asset: null,
            stance: null
        },

        // ==========================================
        // ۲. مقداردهی اولیه (Initialization)
        // ==========================================
        async init() {
            this.applyTheme();
            this.detectProvider();
            await this.loadData();

            // ناظر تغییر تب جهت بارگذاری مجدد نمودارها
            this.$watch('activeTab', (newTab) => {
                if (newTab === 'bi') {
                    this.$nextTick(() => {
                        this.initOrUpdateCharts();
                    });
                }
                this.$nextTick(() => {
                    if (window.lucide) lucide.createIcons();
                });
            });

            // تنظیم آیکون‌ها
            this.$nextTick(() => {
                if (window.lucide) lucide.createIcons();
            });
        },

        // مدیریت تم
        toggleDarkMode() {
            this.darkMode = !this.darkMode;
            localStorage.setItem('doe_dark_mode', this.darkMode);
            this.applyTheme();
            if (this.activeTab === 'bi') {
                this.initOrUpdateCharts();
            }
        },

        applyTheme() {
            if (this.darkMode) {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }
        },

        // ==========================================
        // ۳. بارگذاری و فیلتر داده‌ها
        // ==========================================
        async loadData() {
            this.loading = true;
            this.error = null;
            try {
                const response = await fetch(`news_data.json?t=${Date.now()}`);
                if (!response.ok) {
                    throw new Error(`عدم موفقیت در دریافت پایگاه داده (${response.status})`);
                }
                const data = await response.json();
                
                this.news = Array.isArray(data.articles) ? data.articles : [];
                this.kpis = data.kpis || this.kpis;
                this.metadata = data.metadata || this.metadata;

                this.applyFilters();
            } catch (err) {
                console.error("خطا در بارگذاری داده‌های مانیتورینگ:", err);
                this.error = "خطا در بارگذاری پایگاه داده اخبار زیست‌محیطی. لطفاً از اجرای بی‌نقص اکشن GitHub مطمئن شوید.";
            } finally {
                this.loading = false;
                this.$nextTick(() => {
                    if (window.lucide) lucide.createIcons();
                });
            }
        },

        applyFilters() {
            const query = this.searchQuery.trim().toLowerCase();

            this.filteredNews = this.news.filter(item => {
                // ۱. جستجوی متنی
                const matchSearch = !query || 
                    (item.title && item.title.toLowerCase().includes(query)) ||
                    (item.summary && item.summary.toLowerCase().includes(query)) ||
                    (item.province && item.province.toLowerCase().includes(query)) ||
                    (item.environmental_asset && item.environmental_asset.toLowerCase().includes(query));

                // ۲. فیلتر حوزه تخصصی
                const matchCategory = this.selectedCategory === 'all' || item.category === this.selectedCategory;

                // ۳. فیلتر استان
                const matchProvince = this.selectedProvince === 'all' || item.province === this.selectedProvince;

                // ۴. فیلتر سرمایه محیط زیستی
                const matchAsset = this.selectedAsset === 'all' || item.environmental_asset === this.selectedAsset;

                // ۵. فیلتر جهت‌گیری رسانه‌ای
                const matchStance = this.selectedStance === 'all' || item.doe_stance === this.selectedStance;

                // ۶. فیلتر سطح بحران
                const matchSeverity = this.selectedSeverity === 'all' || item.severity === this.selectedSeverity;

                // ۷. فیلتر خبرگزاری
                const matchAgency = this.selectedAgency === 'all' || item.agency === this.selectedAgency;

                return matchSearch && matchCategory && matchProvince && matchAsset && matchStance && matchSeverity && matchAgency;
            });

            this.$nextTick(() => {
                if (window.lucide) lucide.createIcons();
            });
        },

        resetFilters() {
            this.searchQuery = '';
            this.selectedCategory = 'all';
            this.selectedProvince = 'all';
            this.selectedAsset = 'all';
            this.selectedStance = 'all';
            this.selectedSeverity = 'all';
            this.selectedAgency = 'all';
            this.applyFilters();
        },

        // ==========================================
        // ۴. استایل‌ها، نشان‌ها و دسته‌بندی‌ها
        // ==========================================
        getCategoryStyle(category) {
            const styles = {
                'هوا و مازوت': 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
                'آب و تالاب': 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-900',
                'حیات وحش و صید': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
                'جنگل و خاک': 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
                'پسماند و صنعت': 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-900',
                'حقوقی و محیط‌بان': 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
                'عمومی و ستادی': 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
            };
            return styles[category] || styles['عمومی و ستادی'];
        },

        getSeverityBadge(sev) {
            if (sev === 'critical') {
                return { text: 'بحرانی', class: 'bg-red-500 text-white font-bold animate-pulse' };
            }
            if (sev === 'warning') {
                return { text: 'هشدار', class: 'bg-amber-500 text-white font-medium' };
            }
            return { text: 'عادی', class: 'bg-emerald-500 text-white' };
        },

        getStanceBadge(stance) {
            if (stance === 'critical_of_doe') {
                return { text: 'انتقادی / مطالبه‌گر', class: 'text-rose-600 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800' };
            }
            if (stance === 'positive_doe') {
                return { text: 'اقدام مثبت سازمان', class: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800' };
            }
            return { text: 'بی‌طرف / گزارشی', class: 'text-slate-600 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700' };
        },

        // ==========================================
        // ۵. موتور هوش مصنوعی چندگانه (Universal AI Engine)
        // ==========================================
        detectProvider() {
            const key = this.apiKey.trim();
            if (key.startsWith('ghp_') || key.startsWith('github_pat_')) {
                this.aiProviderName = 'GitHub Models (Llama 3.3 70B متن‌باز)';
            } else if (key.startsWith('gsk_')) {
                this.aiProviderName = 'Groq Cloud (Llama 3.3 70B فوق‌سریع)';
            } else if (key.length > 20) {
                this.aiProviderName = 'Google Gemini API';
            } else {
                this.aiProviderName = 'تنظیم نشده (نیازمند کلید)';
            }
        },

        saveApiKey() {
            const key = this.apiKey.trim();
            localStorage.setItem('doe_ai_api_key_v2', key);
            this.detectProvider();
            this.keyModalOpen = false;
            alert(`✅ کلید هوش مصنوعی با موفقیت ثبت گردید.\nسرویس فعال‌شده: ${this.aiProviderName}`);
        },

        async callUnifiedAI(promptText, systemInstruction = "شما دستیار ارشد هوش مصنوعی و مشاور عالی ریاست سازمان حفاظت محیط زیست جمهوری اسلامی ایران هستید. لحن شما اداری، رسمی، کارشناسی، مستند، حقوقی و متمرکز بر حفاظت از انفال و محیط زیست کشور است.") {
            const key = this.apiKey.trim();
            if (!key) {
                this.keyModalOpen = true;
                throw new Error("کلید هوش مصنوعی تنظیم نشده است. لطفاً ابتدا توکن گیت‌هاب (GitHub Models) یا کلید Groq خود را وارد نمایید.");
            }

            // ۱. سرویس متن‌باز رسمی گیت‌هاب (GitHub Models - Azure Inference)
            if (key.startsWith('ghp_') || key.startsWith('github_pat_')) {
                const response = await fetch("https://models.inference.ai.azure.com/chat/completions", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${key}`
                    },
                    body: JSON.stringify({
                        model: "meta-llama-3.3-70b-instruct",
                        messages: [
                            { role: "system", content: systemInstruction },
                            { role: "user", content: promptText }
                        ],
                        temperature: 0.35,
                        max_tokens: 3000
                    })
                });

                if (!response.ok) {
                    const errorJson = await response.json().catch(() => ({}));
                    throw new Error(`خطای GitHub Models (${response.status}): ${errorJson.error?.message || response.statusText}`);
                }
                const resData = await response.json();
                return resData.choices[0].message.content;
            }

            // ۲. سرویس فوق سریع Groq (Llama 3.3 70B متن‌باز)
            if (key.startsWith('gsk_')) {
                const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${key}`
                    },
                    body: JSON.stringify({
                        model: "llama-3.3-70b-versatile",
                        messages: [
                            { role: "system", content: systemInstruction },
                            { role: "user", content: promptText }
                        ],
                        temperature: 0.35,
                        max_tokens: 3000
                    })
                });

                if (!response.ok) {
                    const errorJson = await response.json().catch(() => ({}));
                    throw new Error(`خطای Groq API (${response.status}): ${errorJson.error?.message || response.statusText}`);
                }
                const resData = await response.json();
                return resData.choices[0].message.content;
            }

            // ۳. سرویس Gemini با مدل جدید و خطایابی خودکار
            const geminiModels = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-1.5-flash'];
            let lastGeminiError = '';

            for (const model of geminiModels) {
                try {
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
                    const response = await fetch(url, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: `${systemInstruction}\n\n${promptText}` }] }],
                            generationConfig: { temperature: 0.35, maxOutputTokens: 3000 }
                        })
                    });

                    if (response.ok) {
                        const resData = await response.json();
                        return resData.candidates[0].content.parts[0].text;
                    } else {
                        const err = await response.json().catch(() => ({}));
                        lastGeminiError = err.error?.message || response.statusText;
                    }
                } catch (e) {
                    lastGeminiError = e.message;
                }
            }

            throw new Error(`خطای سرویس هوش مصنوعی: ${lastGeminiError || 'عدم امکان برقراری ارتباط با مدل انتخابی'}`);
        },

        // ==========================================
        // ۶. تولید اسناد رسمی، بولتن و مکاتبات
        // ==========================================
        async generateGovernmentBulletin() {
            this.aiModalOpen = true;
            this.aiLoading = true;
            this.aiResult = '';

            const today = new Date().toLocaleDateString('fa-IR');
            this.aiDocMeta = {
                title: 'بولتن راهبردی و گزارش وضعیت رخدادهای زیست‌محیطی کشور',
                docNumber: `DOE-GOV-${Math.floor(1000 + Math.random() * 9000)}`,
                date: today,
                classification: 'خیلی محرمانه - ویژه اعضای محترم هیئت دولت',
                targetProvince: 'سراسر کشور',
                targetNewsTitle: 'خلاصه وضعیت بحران‌های زیست‌محیطی ۲۴ ساعت گذشته'
            };

            const criticalNews = this.news.filter(n => n.severity === 'critical').slice(0, 10);
            const warningNews = this.news.filter(n => n.severity === 'warning').slice(0, 6);

            const prompt = `
اطلاعات برخط پایش محیط زیست ایران در تاریخ ${today}:
- وضعیت بحران ملی (DEFCON): سطح ${this.kpis.defcon_level} (${this.kpis.defcon_label})
- تعداد کل اخبار بحرانی قرمز: ${this.kpis.critical_count}
- تعداد اخبار زرد و هشدار: ${this.kpis.warning_count}
- استان دارای بالاترین بار بحرانی: ${this.kpis.top_crisis_province}
- درصد اخبار مطالبه‌گر یا منتقد سازمان: ${this.kpis.criticism_rate}٪

فهرست رخدادهای قرمز بحرانی اخیر:
${criticalNews.map((n, i) => `${i+1}. [استان: ${n.province} | حوزه: ${n.category}] ${n.title} (منبع: ${n.agency})`).join('\n')}

فهرست رخدادهای زرد (هشدار):
${warningNews.map((n, i) => `${i+1}. [استان: ${n.province}] ${n.title}`).join('\n')}

دستورالعمل تدوین بولتن رسمی:
لطفاً یک بولتن تحلیلی و راهبردی سطح عالی (Executive Briefing) برای «معاون رئیس‌جمهور و رئیس سازمان حفاظت محیط زیست جهت ارائه در جلسه هیئت وزیران» تنظیم فرمایید. این سند باید با ساختار زیر باشد:
1. خلاصه اجرایی وضعیت زیست‌محیطی ۲۴ ساعت اخیر کشور (Executive Summary)
2. تحلیل کانون‌های اصلی تنش به تفکیک (آب و تالاب، کیفیت هوا و سوخت، حیات وحش، پسماند صنعتی)
3. بررسی جریان رسانه‌ای، انتقادات فعالان محیط زیست و میزان حساسیت افکار عمومی
4. جدول تکالیف پیشنهادی به تفکیک وزارت‌خانه‌های ذیربط (وزارت نفت، وزارت نیرو، وزارت صمت، وزارت کشور و جهاد کشاورزی)
5. پیشنهادات تصمیم‌گیری فوری جهت تصویب در جلسه هیئت دولت
`;

            try {
                const responseText = await this.callUnifiedAI(prompt);
                this.aiResult = marked.parse(responseText);
            } catch (err) {
                this.aiResult = `<div class="p-5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl font-medium">❌ خطا در تولید بولتن: ${err.message}</div>`;
            } finally {
                this.aiLoading = false;
            }
        },

        async generateProvinceOrder(item) {
            this.aiModalOpen = true;
            this.aiLoading = true;
            this.aiResult = '';

            const today = new Date().toLocaleDateString('fa-IR');
            this.aiDocMeta = {
                title: `ابلاغیه فوری و دستور عملیاتی پایش بحران محیط‌زیستی`,
                docNumber: `DOE-ORD-${Math.floor(1000 + Math.random() * 9000)}`,
                date: today,
                classification: 'فوری - اقدام آنی ۴۸ ساعته',
                targetProvince: item.province,
                targetNewsTitle: item.title
            };

            const prompt = `
موضوع رخداد: ${item.title}
استان هدف: ${item.province}
حوزه موضوعی: ${item.category}
منبع گزارش: ${item.agency}
شرح خلاصه: ${item.summary}

دستورالعمل تدوین ابلاغیه:
به عنوان رئیس سازمان حفاظت محیط زیست کشور، یک «دستور فوری و الزام‌آور اداری» خطاب به «مدیرکل حفاظت محیط زیست استان ${item.province}» تنظیم کنید که دارای بندهای مشخص زیر باشد:
۱. اخطار قانونی و یادآوری وظایف نظارتی اداره‌کل استان بر اساس قوانین حفاظت و بهسازی محیط زیست.
۲. مأموریت به یگان حفاظت و کارشناسان پایش جهت بازرسی سرزده میدانی در کمتر از ۲۴ ساعت.
۳. هماهنگی فوری با دادستان عمومی و انقلاب مرکز استان و طرح شکایت قضایی در صورت احراز جرم یا تخلف زیست‌محیطی.
۴. الزام به ارسال گزارش مکتوب، مصور و آزمایشگاهی ظرف ۴۸ ساعت به دبیرخانه ستاد مرکزی.
۵. تعیین تکلیف مواجهه رسانه‌ای و اطلاع‌رسانی شفاف به مردم استان جهت آرامش‌بخشی به جامعه.
`;

            try {
                const responseText = await this.callUnifiedAI(prompt);
                this.aiResult = marked.parse(responseText);
            } catch (err) {
                this.aiResult = `<div class="p-5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl font-medium">❌ خطا در صدور دستور استانی: ${err.message}</div>`;
            } finally {
                this.aiLoading = false;
            }
        },

        async generateMediaResponse(item) {
            this.aiModalOpen = true;
            this.aiLoading = true;
            this.aiResult = '';

            const today = new Date().toLocaleDateString('fa-IR');
            this.aiDocMeta = {
                title: `بیانیه و جوابیه رسمی سازمان حفاظت محیط زیست`,
                docNumber: `DOE-PR-${Math.floor(1000 + Math.random() * 9000)}`,
                date: today,
                classification: 'جهت انتشار عمومی در خبرگزاری‌ها و مطبوعات',
                targetProvince: item.province,
                targetNewsTitle: item.title
            };

            const prompt = `
تیتر خبر یا گزارش رسانه‌ای: ${item.title}
رسانه منتشرکننده: خبرگزاری ${item.agency}
حوزه: ${item.category} در استان ${item.province}
جهت‌گیری خبر: انتقادی / پیگیری تخلف و کاستی‌ها

دستورالعمل تدوین جوابیه:
به عنوان «مدیرکل روابط عمومی و امور رسانه سازمان حفاظت محیط زیست»، جوابیه‌ای مستند، محترمانه، منطبق بر اصول حرفه‌ای و مبتنی بر قانون مطبوعات برای مدیرمسئول خبرگزاری ${item.agency} تنظیم کنید که:
۱. از مسئولیت‌پذیری رسانه و دغدغه‌مندی خبرنگاران در صیانت از انفال الهی تقدیر شود.
۲. اقدامات عملیاتی، پایش‌های آزمایشگاهی و پیگیری‌های حقوقی انجام‌شده توسط سازمان در این موضوع با ذکر مصادیق تشریح گردد.
۳. ابعاد قانونی و محدودیت‌های سایر دستگاه‌های همکار (نظیر تکالیف صنایع، منابع طبیعی، نیرو و...) با حفظ اصل پاسخگویی شفاف تبیین شود.
۴. اقدامات در حال اجرا و برنامه‌های اصلاحی با لحنی اطمینان‌بخش و امیدآفرین به اطلاع شهروندان رسانده شود.
`;

            try {
                const responseText = await this.callUnifiedAI(prompt);
                this.aiResult = marked.parse(responseText);
            } catch (err) {
                this.aiResult = `<div class="p-5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl font-medium">❌ خطا در تولید جوابیه رسانه‌ای: ${err.message}</div>`;
            } finally {
                this.aiLoading = false;
            }
        },

        async runCustomCopilot(promptOverride = null) {
            const query = promptOverride || this.copilotPrompt;
            if (!query.trim()) return;

            this.aiModalOpen = true;
            this.copilotModalOpen = false;
            this.aiLoading = true;
            this.aiResult = '';

            const today = new Date().toLocaleDateString('fa-IR');
            this.aiDocMeta = {
                title: 'تحلیل کارشناسی و راهبردی دستیار هوشمند محیط زیست',
                docNumber: `DOE-COPILOT-${Math.floor(1000 + Math.random() * 9000)}`,
                date: today,
                classification: 'سند مشورتی کارشناسی ارشد',
                targetProvince: 'ستاد مرکزی',
                targetNewsTitle: query
            };

            const sampleNewsContext = this.news.slice(0, 20).map(n => 
                `• [${n.province} | ${n.category} | وضعیت: ${n.severity}] ${n.title}`
            ).join('\n');

            const prompt = `
داده‌های حاصل از آخرین پایش زیست‌محیطی سراسر کشور:
${sampleNewsContext}

پرسش، دغدغه یا دستور کار ارجاع‌شده توسط ریاست سازمان:
"${query}"

دستورالعمل:
بر مبنای آخرین داده‌های واصله و احکام برنامه هفتم پیشرفت و قوانین محیط زیستی کشور، گزارشی تحلیلی، واقع‌بینانه و شامل سناریوهای اقدام کوتاه‌مدت (یک ماهه) و میان‌مدت تدوین فرمایید.
`;

            try {
                const responseText = await this.callUnifiedAI(prompt);
                this.aiResult = marked.parse(responseText);
            } catch (err) {
                this.aiResult = `<div class="p-5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl font-medium">❌ خطا در پردازش دستیار هوشمند: ${err.message}</div>`;
            } finally {
                this.aiLoading = false;
            }
        },

        printDocument() {
            window.print();
        },

        copyDocument() {
            const contentBox = document.getElementById('printable-doc-content');
            if (contentBox) {
                navigator.clipboard.writeText(contentBox.innerText);
                alert('✅ متن کامل سند اداری در حافظه کلیپ‌بورد کپی شد.');
            }
        },

        // ==========================================
        // ۷. خروجی اکسل استاندارد (CSV UTF-8 BOM)
        // ==========================================
        exportToExcel() {
            if (!this.filteredNews.length) {
                alert('هیچ داده‌ای برای صدور خروجی وجود ندارد.');
                return;
            }

            const headers = ['شناسه خبر', 'عنوان رخداد', 'استان', 'حوزه تخصصی', 'سطح بحران', 'رویکرد رسانه', 'سرمایه زیست‌محیطی', 'خبرگزاری', 'تاریخ شمسی', 'پیوند اصلی'];
            const rows = this.filteredNews.map(item => [
                `"${item.id}"`,
                `"${(item.title || '').replace(/"/g, '""')}"`,
                `"${item.province || ''}"`,
                `"${item.category || ''}"`,
                `"${item.severity || ''}"`,
                `"${item.doe_stance || ''}"`,
                `"${item.environmental_asset || ''}"`,
                `"${item.agency || ''}"`,
                `"${item.jalali_date || ''}"`,
                `"${item.link || ''}"`
            ]);

            const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const downloadLink = document.createElement('a');
            downloadLink.setAttribute('href', url);
            downloadLink.setAttribute('download', `DOE_Monitoring_Data_${Date.now()}.csv`);
            document.body.appendChild(downloadLink);
            downloadLink.click();
            document.body.removeChild(downloadLink);
        },

        // ==========================================
        // ۸. تحلیل داده‌ها و مصورسازی (Chart.js BI)
        // ==========================================
        initOrUpdateCharts() {
            if (typeof Chart === 'undefined') return;

            const isDark = this.darkMode;
            const textColor = isDark ? '#cbd5e1' : '#334155';
            const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';

            // ۱. نمودار دسته‌بندی موضوعی (Doughnut)
            const catCounts = {};
            this.news.forEach(n => {
                catCounts[n.category] = (catCounts[n.category] || 0) + 1;
            });
            const catLabels = Object.keys(catCounts);
            const catData = Object.values(catCounts);

            const ctxCat = document.getElementById('chartCategory');
            if (ctxCat) {
                if (this.charts.category) this.charts.category.destroy();
                this.charts.category = new Chart(ctxCat, {
                    type: 'doughnut',
                    data: {
                        labels: catLabels,
                        datasets: [{
                            data: catData,
                            backgroundColor: ['#ef4444', '#06b6d4', '#f59e0b', '#10b981', '#8b5cf6', '#3b82f6', '#64748b'],
                            borderWidth: 2,
                            borderColor: isDark ? '#1e293b' : '#ffffff'
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { position: 'bottom', labels: { color: textColor, font: { family: 'Vazirmatn' } } }
                        }
                    }
                });
            }

            // ۲. نمودار استان‌های پرتنش (Horizontal Bar)
            const provCounts = {};
            this.news.forEach(n => {
                if (n.province && n.province !== 'نامشخص' && n.province !== 'ستادی / ملی') {
                    provCounts[n.province] = (provCounts[n.province] || 0) + 1;
                }
            });
            const sortedProv = Object.entries(provCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
            const provLabels = sortedProv.map(p => p[0]);
            const provData = sortedProv.map(p => p[1]);

            const ctxProv = document.getElementById('chartProvinces');
            if (ctxProv) {
                if (this.charts.province) this.charts.province.destroy();
                this.charts.province = new Chart(ctxProv, {
                    type: 'bar',
                    data: {
                        labels: provLabels,
                        datasets: [{
                            label: 'تعداد اخبار ثبت‌شده',
                            data: provData,
                            backgroundColor: '#059669',
                            borderRadius: 8
                        }]
                    },
                    options: {
                        indexAxis: 'y',
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { display: false }
                        },
                        scales: {
                            x: { grid: { color: gridColor }, ticks: { color: textColor } },
                            y: { grid: { display: false }, ticks: { color: textColor, font: { family: 'Vazirmatn' } } }
                        }
                    }
                });
            }

            // ۳. نمودار سرمایه‌های زیست‌محیطی تحت تنش (Bar)
            const assetCounts = {};
            this.news.forEach(n => {
                if (n.environmental_asset && n.environmental_asset !== 'نامشخص') {
                    assetCounts[n.environmental_asset] = (assetCounts[n.environmental_asset] || 0) + 1;
                }
            });
            const sortedAssets = Object.entries(assetCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);
            const ctxAsset = document.getElementById('chartAssets');
            if (ctxAsset) {
                if (this.charts.asset) this.charts.asset.destroy();
                this.charts.asset = new Chart(ctxAsset, {
                    type: 'bar',
                    data: {
                        labels: sortedAssets.map(a => a[0]),
                        datasets: [{
                            label: 'رویدادهای بحرانی متناظر',
                            data: sortedAssets.map(a => a[1]),
                            backgroundColor: '#d97706',
                            borderRadius: 8
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { display: false }
                        },
                        scales: {
                            x: { grid: { display: false }, ticks: { color: textColor, font: { family: 'Vazirmatn' } } },
                            y: { grid: { color: gridColor }, ticks: { color: textColor } }
                        }
                    }
                });
            }

            // ۴. نمودار رویکرد رسانه‌ها نسبت به سازمان (Bar)
            const agencyStance = {};
            this.news.forEach(n => {
                if (!agencyStance[n.agency]) {
                    agencyStance[n.agency] = { critical: 0, neutral: 0, positive: 0 };
                }
                if (n.doe_stance === 'critical_of_doe') agencyStance[n.agency].critical++;
                else if (n.doe_stance === 'positive_doe') agencyStance[n.agency].positive++;
                else agencyStance[n.agency].neutral++;
            });

            const topAgencies = Object.keys(agencyStance).slice(0, 7);
            const ctxStance = document.getElementById('chartStanceAgency');
            if (ctxStance) {
                if (this.charts.stance) this.charts.stance.destroy();
                this.charts.stance = new Chart(ctxStance, {
                    type: 'bar',
                    data: {
                        labels: topAgencies,
                        datasets: [
                            {
                                label: 'انتقادی / مطالبه‌گر',
                                data: topAgencies.map(a => agencyStance[a].critical),
                                backgroundColor: '#f43f5e',
                                borderRadius: 6
                            },
                            {
                                label: 'بی‌طرف / گزارشی',
                                data: topAgencies.map(a => agencyStance[a].neutral),
                                backgroundColor: '#94a3b8',
                                borderRadius: 6
                            },
                            {
                                label: 'مثبت / تبیینی',
                                data: topAgencies.map(a => agencyStance[a].positive),
                                backgroundColor: '#10b981',
                                borderRadius: 6
                            }
                        ]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { position: 'bottom', labels: { color: textColor, font: { family: 'Vazirmatn' } } }
                        },
                        scales: {
                            x: { stacked: true, grid: { display: false }, ticks: { color: textColor, font: { family: 'Vazirmatn' } } },
                            y: { stacked: true, grid: { color: gridColor }, ticks: { color: textColor } }
                        }
                    }
                });
            }
        },

        // ==========================================
        // ۹. توابع کمکی اطلس و اتاق وضعیت قرمز
        // ==========================================
        get topProvincesList() {
            const counts = {};
            this.news.forEach(n => {
                if (n.province && n.province !== 'نامشخص' && n.province !== 'ستادی / ملی') {
                    counts[n.province] = (counts[n.province] || 0) + 1;
                }
            });
            return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10);
        },

        get atlasAssetsStats() {
            const counts = {};
            this.news.forEach(n => {
                if (n.environmental_asset && n.environmental_asset !== 'نامشخص') {
                    counts[n.environmental_asset] = (counts[n.environmental_asset] || 0) + 1;
                }
            });
            return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
        },

        get criticalNews() {
            return this.news.filter(n => n.severity === 'critical');
        },

        get criticStanceNews() {
            return this.news.filter(n => n.doe_stance === 'critical_of_doe');
        }
    }));
});

/**
 * سامانه ملی فرماندهی و رصد هوشمند محیط زیست ایران
 * نگارش: 2.1 (موتور چندگانه: GitHub Models / Groq Llama 3.3 / Gemini)
 * پایشگر اخبار بحرانی محیط زیست و تولید اسناد راهبردی
 */

document.addEventListener('alpine:init', () => {
    Alpine.data('commandCenter', () => ({
        // داده‌ها و وضعیت اصلی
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
        
        // تب‌ها و لایه‌های مدیریتی
        activeTab: 'command', // command, bi, atlas, redroom
        loading: true,
        error: null,
        
        // فیلترها
        searchQuery: '',
        selectedCategory: 'all',
        selectedProvince: 'all',
        selectedAsset: 'all',
        selectedStance: 'all',
        selectedSeverity: 'all',
        selectedAgency: 'all',
        
        // هوش مصنوعی و کلید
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
        
        // تم تیره/روشن
        darkMode: localStorage.getItem('doe_dark_mode') === 'true',

        // مقداردهی اولیه
        async init() {
            this.applyTheme();
            this.detectProvider();
            await this.loadData();
            
            // بازآرایی آیکون‌ها
            this.$nextTick(() => {
                if (window.lucide) lucide.createIcons();
            });
        },

        toggleDarkMode() {
            this.darkMode = !this.darkMode;
            localStorage.setItem('doe_dark_mode', this.darkMode);
            this.applyTheme();
        },

        applyTheme() {
            if (this.darkMode) {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }
        },

        detectProvider() {
            const key = this.apiKey.trim();
            if (key.startsWith('ghp_') || key.startsWith('github_pat_')) {
                this.aiProviderName = 'GitHub Models (Llama 3.3 70B - متن‌باز)';
            } else if (key.startsWith('gsk_')) {
                this.aiProviderName = 'Groq Cloud (Llama 3.3 70B - فوق سریع)';
            } else if (key.length > 20) {
                this.aiProviderName = 'Google Gemini API';
            } else {
                this.aiProviderName = 'تنظیم نشده';
            }
        },

        saveApiKey() {
            localStorage.setItem('doe_ai_api_key_v2', this.apiKey.trim());
            this.detectProvider();
            this.keyModalOpen = false;
            alert(`✅ کلید هوش مصنوعی ذخیره شد.\nسرویس شناسایی‌شده: ${this.aiProviderName}`);
        },

        async loadData() {
            this.loading = true;
            this.error = null;
            try {
                const res = await fetch(`news_data.json?t=${Date.now()}`);
                if (!res.ok) throw new Error(`خطا در بارگذاری داده‌ها (${res.status})`);
                const data = await res.json();
                
                this.news = data.articles || [];
                this.kpis = data.kpis || this.kpis;
                this.metadata = data.metadata || this.metadata;
                
                this.applyFilters();
            } catch (err) {
                console.error(err);
                this.error = 'عدم دسترسی به داده‌های مانیتورینگ. لطفاً از اجرای موفق GitHub Action اطمینان حاصل کنید.';
            } finally {
                this.loading = false;
                this.$nextTick(() => {
                    if (window.lucide) lucide.createIcons();
                });
            }
        },

        // فیلترهای ترکیبی
        applyFilters() {
            this.filteredNews = this.news.filter(item => {
                const matchSearch = !this.searchQuery || 
                    item.title.includes(this.searchQuery) || 
                    item.summary.includes(this.searchQuery) ||
                    item.province.includes(this.searchQuery) ||
                    item.environmental_asset.includes(this.searchQuery);

                const matchCat = this.selectedCategory === 'all' || item.category === this.selectedCategory;
                const matchProv = this.selectedProvince === 'all' || item.province === this.selectedProvince;
                const matchAsset = this.selectedAsset === 'all' || item.environmental_asset === this.selectedAsset;
                const matchStance = this.selectedStance === 'all' || item.doe_stance === this.selectedStance;
                const matchSev = this.selectedSeverity === 'all' || item.severity === this.selectedSeverity;
                const matchAgency = this.selectedAgency === 'all' || item.agency === this.selectedAgency;

                return matchSearch && matchCat && matchProv && matchAsset && matchStance && matchSev && matchAgency;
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
            if (sev === 'critical') return { text: 'بحرانی', class: 'bg-red-500 text-white animate-pulse' };
            if (sev === 'warning') return { text: 'هشدار', class: 'bg-amber-500 text-white' };
            return { text: 'عادی', class: 'bg-emerald-500 text-white' };
        },

        getStanceBadge(stance) {
            if (stance === 'critical_of_doe') return { text: 'انتقادی / مطالبه‌گر', class: 'text-rose-600 bg-rose-50 dark:bg-rose-900/30' };
            if (stance === 'positive_doe') return { text: 'عملکرد مثبت سازمان', class: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30' };
            return { text: 'بی‌طرف / گزارشی', class: 'text-slate-600 bg-slate-50 dark:bg-slate-800' };
        },

        // موتور فراخوانی هوش مصنوعی جامع (GitHub / Groq / Gemini)
        async callUnifiedAI(promptText, systemInstruction = "شما دستیار ارشد هوش مصنوعی و تحلیل‌گر ارشد ریاست سازمان حفاظت محیط زیست ایران هستید. پاسخ‌ها باید کاملاً رسمی، دقیق، اداری، بدون شعار و مبتنی بر ضوابط قانونی و کارشناسی محیط زیست ایران باشند.") {
            const key = this.apiKey.trim();
            if (!key) {
                this.keyModalOpen = true;
                throw new Error("لطفاً ابتدا کلید API خود (توکن گیت‌هاب، Groq یا Gemini) را وارد کنید.");
            }

            // ۱. حالت گیت‌هاب (GitHub Models)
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
                        temperature: 0.3,
                        max_tokens: 3000
                    })
                });

                if (!response.ok) {
                    const errData = await response.json().catch(() => ({}));
                    throw new Error(`خطای GitHub Models (${response.status}): ${errData.error?.message || response.statusText}`);
                }
                const resData = await response.json();
                return resData.choices[0].message.content;
            }

            // ۲. حالت Groq (Llama 3.3 70B)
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
                        temperature: 0.3,
                        max_tokens: 3000
                    })
                });

                if (!response.ok) {
                    const errData = await response.json().catch(() => ({}));
                    throw new Error(`خطای Groq (${response.status}): ${errData.error?.message || response.statusText}`);
                }
                const resData = await response.json();
                return resData.choices[0].message.content;
            }

            // ۳. حالت پشتیبان Google Gemini
            const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${key}`;
            const response = await fetch(geminiUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: `${systemInstruction}\n\n${promptText}` }] }],
                    generationConfig: { temperature: 0.3, maxOutputTokens: 3000 }
                })
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error(`خطای Gemini (${response.status}): ${errData.error?.message || response.statusText}`);
            }
            const resData = await response.json();
            return resData.candidates[0].content.parts[0].text;
        },

        // تولید بولتن هیئت دولت
        async generateGovernmentBulletin() {
            this.aiModalOpen = true;
            this.aiLoading = true;
            this.aiResult = '';
            
            const now = new Date().toLocaleDateString('fa-IR');
            this.aiDocMeta = {
                title: 'بولتن راهبردی و گزارش وضعیت بحران‌های محیط‌زیستی کشور',
                docNumber: `DOE-GOV-${Math.floor(1000 + Math.random() * 9000)}`,
                date: now,
                classification: 'خیلی محرمانه - ویژه اعضای هیئت دولت',
                targetProvince: 'سراسر کشور',
                targetNewsTitle: 'خلاصه وضعیت بحران‌های ۲۴ ساعت گذشته'
            };

            const criticalItems = this.news.filter(n => n.severity === 'critical').slice(0, 8);
            const warningItems = this.news.filter(n => n.severity === 'warning').slice(0, 5);

            const prompt = `
اطلاعات پایش برخط محیط زیست ایران در تاریخ ${now}:
- وضعیت بحران ملی (DEFCON): سطح ${this.kpis.defcon_level} (${this.kpis.defcon_label})
- تعداد کل اخبار بحرانی قرمز: ${this.kpis.critical_count}
- استان دارای بیشترین تنش: ${this.kpis.top_crisis_province}

عناوین اخبار بحرانی قرمز:
${criticalItems.map((n, i) => `${i+1}. [استان ${n.province} | بخش ${n.category}] ${n.title} (منبع: ${n.agency})`).join('\n')}

عناوین اخبار زرد و هشدار:
${warningItems.map((n, i) => `${i+1}. [استان ${n.province}] ${n.title}`).join('\n')}

دستورالعمل: لطفاً یک بولتن تحلیلی مدیریتی سطح عالی (Executive Brief) در قالب مارک‌داون برای «معاون رئیس‌جمهور و رئیس سازمان حفاظت محیط زیست جهت ارائه به هیئت دولت» تدوین کنید که شامل بخش‌های زیر باشد:
1. خلاصه اجرایی وضعیت زیست‌محیطی کشور در ۲۴ ساعت گذشته
2. کانون‌های اصلی بحران و تهدیدات آنی (تفکیک به آب/هوا/پسماند/حیات وحش)
3. تحلیل موج رسانه‌ای و مطالبات افکار عمومی
4. جدول دستورات پیشنهادی به تفکیک وزرای ذیربط (وزارت نیرو، نفت، صمت، کشور)
5. پیشنهاد اقدام عاجل رئیس سازمان در جلسه هیئت وزیران
`;

            try {
                const result = await this.callUnifiedAI(prompt);
                this.aiResult = marked.parse(result);
            } catch (err) {
                this.aiResult = `<div class="p-4 bg-red-50 text-red-700 rounded-2xl border border-red-200">❌ ${err.message}</div>`;
            } finally {
                this.aiLoading = false;
            }
        },

        // دستور اقدام استانی
        async generateProvinceOrder(item) {
            this.aiModalOpen = true;
            this.aiLoading = true;
            this.aiResult = '';

            const now = new Date().toLocaleDateString('fa-IR');
            this.aiDocMeta = {
                title: `ابلاغیه فوری و دستور عملیاتی پایش زیست‌محیطی`,
                docNumber: `DOE-ORD-${Math.floor(1000 + Math.random() * 9000)}`,
                date: now,
                classification: 'فوری - اقدام آنی',
                targetProvince: item.province,
                targetNewsTitle: item.title
            };

            const prompt = `
موضوع رخداد: ${item.title}
استان: ${item.province}
حوزه تخصصی: ${item.category}
منبع خبر: ${item.agency}
خلاصه رویداد: ${item.summary}

دستورالعمل: یک «حکم مأموریت و ابلاغیه اداری آنی» از سوی معاون رئیس‌جمهور به «مدیرکل حفاظت محیط زیست استان ${item.province}» تنظیم کنید.
شامل:
۱. شرح مختصر تهدید و اعلام بازه زمانی ۴۸ ساعته برای ارسال گزارش میدانی
۲. ۵ دستور کار فنی مشخص (اعزام یگان حفاظت، پایش آزمایشگاهی، اخطار به صنایع، پلمب یا اعلام جرم در مراجع قضایی)
۳. هماهنگی با دادستان استان و استانداری
۴. تعیین مسئول پاسخگویی به افکار عمومی در استان
`;

            try {
                const result = await this.callUnifiedAI(prompt);
                this.aiResult = marked.parse(result);
            } catch (err) {
                this.aiResult = `<div class="p-4 bg-red-50 text-red-700 rounded-2xl border border-red-200">❌ ${err.message}</div>`;
            } finally {
                this.aiLoading = false;
            }
        },

        // جوابیه رسمی رسانه‌ای
        async generateMediaResponse(item) {
            this.aiModalOpen = true;
            this.aiLoading = true;
            this.aiResult = '';

            const now = new Date().toLocaleDateString('fa-IR');
            this.aiDocMeta = {
                title: `بیانیه و جوابیه رسمی سازمان حفاظت محیط زیست`,
                docNumber: `DOE-PR-${Math.floor(1000 + Math.random() * 9000)}`,
                date: now,
                classification: 'جهت انتشار عمومی در رسانه‌ها',
                targetProvince: item.province,
                targetNewsTitle: item.title
            };

            const prompt = `
تیتر گزارش رسانه‌ای منتشر شده: ${item.title}
خبرگزاری منتشرکننده: ${item.agency}
موضوع: ${item.category} در استان ${item.province}
رویکرد خبر: انتقادی / مطالبه‌گرانه

دستورالعمل: به عنوان مدیرکل روابط عمومی و امور رسانه سازمان حفاظت محیط زیست، یک «جوابیه متقن، اخلاقی، فنی و مستند» خطاب به مدیرمسئول خبرگزاری ${item.agency} تنظیم کنید که:
۱. ضمن تشکر از دغدغه‌مندی اصحاب رسانه، اقدامات عملیاتی سازمان در این خصوص را تشریح کند.
۲. آمار و قوانین بالادستی مربوطه را یادآوری نماید.
۳. از سیاه‌نمایی غیرکارشناسی جلوگیری کرده و اقدامات اصلاحی در حال انجام را به زبان امیدبخش و شفاف برای مردم تبیین کند.
`;

            try {
                const result = await this.callUnifiedAI(prompt);
                this.aiResult = marked.parse(result);
            } catch (err) {
                this.aiResult = `<div class="p-4 bg-red-50 text-red-700 rounded-2xl border border-red-200">❌ ${err.message}</div>`;
            } finally {
                this.aiLoading = false;
            }
        },

        // دستیار و تحلیل‌گر سفارشی (Copilot)
        async runCustomCopilot() {
            if (!this.copilotPrompt.trim()) return;
            this.aiModalOpen = true;
            this.copilotModalOpen = false;
            this.aiLoading = true;
            this.aiResult = '';

            const now = new Date().toLocaleDateString('fa-IR');
            this.aiDocMeta = {
                title: 'گزارش تحلیل راهبردی و پاسخ به پرسش مدیریتی',
                docNumber: `DOE-AI-${Math.floor(1000 + Math.random() * 9000)}`,
                date: now,
                classification: 'گزارش کارشناسی ارشد',
                targetProvince: 'ستاد مرکزی',
                targetNewsTitle: this.copilotPrompt
            };

            const sampleNews = this.news.slice(0, 15).map(n => `[${n.province}|${n.category}|شدت:${n.severity}] ${n.title}`).join('\n');
            const prompt = `
داده‌های رصد زنده محیط زیست ایران:
${sampleNews}

پرسش یا مأموریت رئیس سازمان:
"${this.copilotPrompt}"

دستورالعمل: به عنوان مشاور ارشد علمی و اجرایی، تحلیلی مستند، عملیاتی و با ارائه راهکارهای ۳۰ روزه و ۱۰۰ روزه تنظیم نمایید.
`;

            try {
                const result = await this.callUnifiedAI(prompt);
                this.aiResult = marked.parse(result);
            } catch (err) {
                this.aiResult = `<div class="p-4 bg-red-50 text-red-700 rounded-2xl border border-red-200">❌ ${err.message}</div>`;
            } finally {
                this.aiLoading = false;
            }
        },

        // چاپ و خروجی سند
        printDocument() {
            window.print();
        },

        copyDocument() {
            const content = document.getElementById('printable-doc-content');
            if (content) {
                navigator.clipboard.writeText(content.innerText);
                alert('✅ متن سند رسمی در کلیپ‌بورد کپی شد.');
            }
        },

        // خروجی اکسل استاندارد با UTF-8 BOM
        exportToExcel() {
            const headers = ['کد خبر', 'عنوان خبر', 'استان', 'حوزه تخصصی', 'سطح بحران', 'رویکرد نسبت به سازمان', 'سرمایه زیست‌محیطی', 'خبرگزاری', 'تاریخ انتشار', 'لینک منبع'];
            
            const rows = this.filteredNews.map(item => [
                `"${item.id}"`,
                `"${item.title.replace(/"/g, '""')}"`,
                `"${item.province}"`,
                `"${item.category}"`,
                `"${item.severity}"`,
                `"${item.doe_stance}"`,
                `"${item.environmental_asset}"`,
                `"${item.agency}"`,
                `"${item.jalali_date}"`,
                `"${item.link}"`
            ]);

            const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            link.setAttribute('download', `DOE_Monitoring_Export_${Date.now()}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }
    }));
});

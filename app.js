/**
 * سامانه ملی فرماندهی و رصد هوشمند محیط زیست ایران
 * نگارش: 2.2 (موتور یکپارچه، پایدار و ضد خطا)
 * پشتیبانی چندگانه: Groq Llama 3.3 / OpenRouter / GitHub Models / Google Gemini
 */

(function () {
    'use strict';

    // تعریف کامپوننت مدیریت سامانه
    function initCommandCenterComponent() {
        Alpine.data('commandCenter', () => ({
            // ==========================================
            // ۱. داده‌ها و وضعیت‌های کلان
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

            // تب‌های ناوبری
            activeTab: 'command', // command | bi | atlas | redroom
            loading: true,
            error: null,

            // فیلترهای جستجو
            searchQuery: '',
            selectedCategory: 'all',
            selectedProvince: 'all',
            selectedAsset: 'all',
            selectedStance: 'all',
            selectedSeverity: 'all',
            selectedAgency: 'all',

            // تم ظاهری
            darkMode: localStorage.getItem('doe_dark_mode') === 'true',

            // سیستم هوش مصنوعی
            apiKey: localStorage.getItem('doe_ai_api_key_v2') || localStorage.getItem('doe_gemini_api_key_v5') || '',
            aiProviderName: 'تنظیم نشده',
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

            // نگه‌دارنده نمونه‌های نمودار Chart.js
            chartInstances: {
                cat: null,
                prov: null,
                asset: null,
                stance: null
            },

            // ==========================================
            // ۲. مقداردهی اولیه
            // ==========================================
            async init() {
                this.applyTheme();
                this.detectProvider();
                await this.loadData();

                // ناظر تغییر تب جهت رندر مجدد نمودارها
                this.$watch('activeTab', (tab) => {
                    if (tab === 'bi') {
                        setTimeout(() => this.renderCharts(), 150);
                    }
                    this.refreshIcons();
                });

                this.refreshIcons();
            },

            refreshIcons() {
                this.$nextTick(() => {
                    if (window.lucide && typeof window.lucide.createIcons === 'function') {
                        window.lucide.createIcons();
                    }
                });
            },

            toggleDarkMode() {
                this.darkMode = !this.darkMode;
                localStorage.setItem('doe_dark_mode', this.darkMode);
                this.applyTheme();
                if (this.activeTab === 'bi') {
                    this.renderCharts();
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
            // ۳. دریافت داده‌های خبری
            // ==========================================
            async loadData() {
                this.loading = true;
                this.error = null;
                try {
                    const res = await fetch(`news_data.json?t=${Date.now()}`);
                    if (!res.ok) throw new Error(`خطای بارگذاری پایگاه داده (${res.status})`);
                    const data = await res.json();

                    this.news = Array.isArray(data.articles) ? data.articles : [];
                    if (data.kpis) this.kpis = Object.assign({}, this.kpis, data.kpis);
                    if (data.metadata) this.metadata = Object.assign({}, this.metadata, data.metadata);

                    this.applyFilters();
                } catch (err) {
                    console.error("خطا در خواندن داده‌ها:", err);
                    this.error = "ارتباط با مخزن داده برقرار نشد. لطفاً بررسی کنید که فایل news_data.json در مخزن موجود باشد.";
                } finally {
                    this.loading = false;
                    this.refreshIcons();
                }
            },

            // ==========================================
            // ۴. منطق فیلتراسیون جامع
            // ==========================================
            applyFilters() {
                const q = (this.searchQuery || '').trim().toLowerCase();

                this.filteredNews = this.news.filter(item => {
                    const title = (item.title || '').toLowerCase();
                    const summary = (item.summary || '').toLowerCase();
                    const prov = (item.province || '').toLowerCase();
                    const asset = (item.environmental_asset || '').toLowerCase();

                    const matchSearch = !q || title.includes(q) || summary.includes(q) || prov.includes(q) || asset.includes(q);
                    const matchCat = this.selectedCategory === 'all' || item.category === this.selectedCategory;
                    const matchProv = this.selectedProvince === 'all' || item.province === this.selectedProvince;
                    const matchAsset = this.selectedAsset === 'all' || item.environmental_asset === this.selectedAsset;
                    const matchStance = this.selectedStance === 'all' || item.doe_stance === this.selectedStance;
                    const matchSev = this.selectedSeverity === 'all' || item.severity === this.selectedSeverity;
                    const matchAgency = this.selectedAgency === 'all' || item.agency === this.selectedAgency;

                    return matchSearch && matchCat && matchProv && matchAsset && matchStance && matchSev && matchAgency;
                });

                this.refreshIcons();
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
                if (stance === 'critical_of_doe') return { text: 'انتقادی / مطالبه‌گر', class: 'text-rose-600 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800' };
                if (stance === 'positive_doe') return { text: 'اقدام مثبت سازمان', class: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800' };
                return { text: 'بی‌طرف / گزارشی', class: 'text-slate-600 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700' };
            },

            // ==========================================
            // ۵. موتور هوش مصنوعی چندگانه (Multi-Provider Engine)
            // ==========================================
            detectProvider() {
                const k = (this.apiKey || '').trim();
                if (k.startsWith('gsk_')) {
                    this.aiProviderName = 'Groq Cloud (Llama 3.3 70B متن‌باز - فوق‌سریع)';
                } else if (k.startsWith('sk-or-')) {
                    this.aiProviderName = 'OpenRouter (Llama 3.3 متن‌باز)';
                } else if (k.startsWith('ghp_') || k.startsWith('github_pat_')) {
                    this.aiProviderName = 'GitHub Models (Meta Llama 3.3)';
                } else if (k.length > 20) {
                    this.aiProviderName = 'Google Gemini API';
                } else {
                    this.aiProviderName = 'تنظیم نشده (نیازمند کلید)';
                }
            },

            saveApiKey() {
                const k = (this.apiKey || '').trim();
                localStorage.setItem('doe_ai_api_key_v2', k);
                this.detectProvider();
                this.keyModalOpen = false;
                alert(`✅ سرویس هوش مصنوعی شناسایی شد:\n${this.aiProviderName}`);
            },

            async callUnifiedAI(promptText, systemInstruction = "شما دستیار ارشد هوش مصنوعی و مشاور عالی ریاست سازمان حفاظت محیط زیست جمهوری اسلامی ایران هستید. لحن شما رسمی، کارشناسی، مستند، اداری و بدون شعار است.") {
                const key = (this.apiKey || '').trim();
                if (!key) {
                    this.keyModalOpen = true;
                    throw new Error("لطفاً ابتدا کلید هوش مصنوعی را در تنظیمات وارد فرمایید.");
                }

                // حالت ۱: سرویس Groq (مدل کاملاً متن‌باز Llama-3.3-70B - سهمیه بسیار بالا و بدون تحریم)
                if (key.startsWith('gsk_')) {
                    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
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
                    if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        throw new Error(`خطای سرور Groq (${res.status}): ${err.error?.message || res.statusText}`);
                    }
                    const data = await res.json();
                    return data.choices[0].message.content;
                }

                // حالت ۲: سرویس OpenRouter (متن‌باز رایگان)
                if (key.startsWith('sk-or-')) {
                    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            "Authorization": `Bearer ${key}`,
                            "HTTP-Referer": window.location.origin,
                            "X-Title": "DOE Iran Monitor"
                        },
                        body: JSON.stringify({
                            model: "meta-llama/llama-3.3-70b-instruct:free",
                            messages: [
                                { role: "system", content: systemInstruction },
                                { role: "user", content: promptText }
                            ]
                        })
                    });
                    if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        throw new Error(`خطای OpenRouter (${res.status}): ${err.error?.message || res.statusText}`);
                    }
                    const data = await res.json();
                    return data.choices[0].message.content;
                }

                // حالت ۳: سرویس رسمی GitHub Models
                if (key.startsWith('ghp_') || key.startsWith('github_pat_')) {
                    const res = await fetch("https://models.inference.ai.azure.com/chat/completions", {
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
                    if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        throw new Error(`خطای GitHub Models (${res.status}): ${err.error?.message || res.statusText}`);
                    }
                    const data = await res.json();
                    return data.choices[0].message.content;
                }

                // حالت ۴: سرویس Google Gemini (با جابجایی خودکار بین مدل‌های فعال)
                const candidateGeminiModels = ['gemini-1.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash'];
                let lastError = '';

                for (const model of candidateGeminiModels) {
                    try {
                        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
                        const res = await fetch(url, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                contents: [{ parts: [{ text: `${systemInstruction}\n\n${promptText}` }] }],
                                generationConfig: { temperature: 0.3, maxOutputTokens: 3000 }
                            })
                        });

                        if (res.ok) {
                            const data = await res.json();
                            return data.candidates[0].content.parts[0].text;
                        } else {
                            const err = await res.json().catch(() => ({}));
                            lastError = err.error?.message || res.statusText;
                        }
                    } catch (e) {
                        lastError = e.message;
                    }
                }

                throw new Error(`پاسخی از مدل‌های هوش مصنوعی دریافت نشد: ${lastError}`);
            },

            // ==========================================
            // ۶. صدور اسناد رسمی و مکاتبات حاکمیتی
            // ==========================================
            safeMarkdownParse(text) {
                if (window.marked && typeof window.marked.parse === 'function') {
                    return window.marked.parse(text);
                }
                return `<pre class="whitespace-pre-wrap font-sans text-sm">${text}</pre>`;
            },

            async generateGovernmentBulletin() {
                this.aiModalOpen = true;
                this.aiLoading = true;
                this.aiResult = '';

                const now = new Date().toLocaleDateString('fa-IR');
                this.aiDocMeta = {
                    title: 'بولتن راهبردی و گزارش وضعیت رخدادهای زیست‌محیطی کشور',
                    docNumber: `DOE-GOV-${Math.floor(1000 + Math.random() * 9000)}`,
                    date: now,
                    classification: 'خیلی محرمانه - ویژه اعضای محترم هیئت دولت',
                    targetProvince: 'سراسر کشور',
                    targetNewsTitle: 'خلاصه وضعیت بحران‌های زیست‌محیطی ۲۴ ساعت گذشته'
                };

                const criticalItems = this.news.filter(n => n.severity === 'critical').slice(0, 8);
                const warningItems = this.news.filter(n => n.severity === 'warning').slice(0, 5);

                const prompt = `
اطلاعات پایش برخط محیط زیست ایران (${now}):
- سطح بحران ملی: سطح ${this.kpis.defcon_level} (${this.kpis.defcon_label})
- اخبار بحرانی قرمز: ${this.kpis.critical_count}
- استان دارای بیشترین تنش: ${this.kpis.top_crisis_province}

اخبار قرمز و اولویت‌دار:
${criticalItems.map((n, i) => `${i+1}. [استان ${n.province} | بخش ${n.category}] ${n.title} (منبع: ${n.agency})`).join('\n')}

اخبار زرد و هشدار:
${warningItems.map((n, i) => `${i+1}. [استان ${n.province}] ${n.title}`).join('\n')}

دستورالعمل: یک بولتن رسمی، مدیریتی و تفکیک‌شده برای «رئیس سازمان جهت ارائه به هیئت دولت» تنظیم فرمایید شامل:
۱. خلاصه اجرایی وضعیت ۲۴ ساعت گذشته
۲. کانون‌های اصلی تنش (آب، هوا، پسماند، حیات‌وحش)
۳. جدول تکالیف پیشنهادی به دستگاه‌های همکار (نفت، نیرو، صمت، کشور)
۴. تصمیمات عاجل پیشنهادی برای تصویب در دولت.
`;

                try {
                    const rawText = await this.callUnifiedAI(prompt);
                    this.aiResult = this.safeMarkdownParse(rawText);
                } catch (err) {
                    this.aiResult = `<div class="p-4 bg-rose-50 text-rose-700 rounded-xl border border-rose-200">❌ ${err.message}</div>`;
                } finally {
                    this.aiLoading = false;
                }
            },

            async generateProvinceOrder(item) {
                this.aiModalOpen = true;
                this.aiLoading = true;
                this.aiResult = '';

                const now = new Date().toLocaleDateString('fa-IR');
                this.aiDocMeta = {
                    title: `ابلاغیه فوری و دستور عملیاتی پایش بحران`,
                    docNumber: `DOE-ORD-${Math.floor(1000 + Math.random() * 9000)}`,
                    date: now,
                    classification: 'فوری - اقدام آنی ظرف ۴۸ ساعت',
                    targetProvince: item.province,
                    targetNewsTitle: item.title
                };

                const prompt = `
موضوع رخداد: ${item.title}
استان: ${item.province}
حوزه: ${item.category}
منبع خبر: ${item.agency}
شرح: ${item.summary}

دستورالعمل: یک حکم مأموریت رسمی و الزام‌آور اداری از سوی معاون رئیس‌جمهور خطاب به «مدیرکل حفاظت محیط زیست استان ${item.province}» تنظیم کنید که شامل:
۱. اعزام فوری تیم‌های بازرسی و آزمایشگاهی یگان حفاظت ظرف ۲۴ ساعت
۲. پیگیری حقوقی و طرح شکایت نزد دادستان مرکز استان
۳. الزام به ارسال گزارش مکتوب ظرف ۴۸ ساعت
۴. تدبیر رسانه‌ای و اقناع افکار عمومی استان.
`;

                try {
                    const rawText = await this.callUnifiedAI(prompt);
                    this.aiResult = this.safeMarkdownParse(rawText);
                } catch (err) {
                    this.aiResult = `<div class="p-4 bg-rose-50 text-rose-700 rounded-xl border border-rose-200">❌ ${err.message}</div>`;
                } finally {
                    this.aiLoading = false;
                }
            },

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
تیتر خبر رسانه: ${item.title}
خبرگزاری: ${item.agency}
موضوع: ${item.category} در استان ${item.province}

دستورالعمل: به عنوان روابط عمومی سازمان، یک جوابیه متقن، شفاف، مستند و محترمانه خطاب به خبرگزاری ${item.agency} تنظیم کنید که ضمن ارج نهادن به حساسیت رسانه، اقدامات عملیاتی سازمان و برنامه‌های اصلاحی را تبیین کرده و با آرامش‌بخشی به جامعه همراه باشد.
`;

                try {
                    const rawText = await this.callUnifiedAI(prompt);
                    this.aiResult = this.safeMarkdownParse(rawText);
                } catch (err) {
                    this.aiResult = `<div class="p-4 bg-rose-50 text-rose-700 rounded-xl border border-rose-200">❌ ${err.message}</div>`;
                } finally {
                    this.aiLoading = false;
                }
            },

            async runCustomCopilot(promptOverride = null) {
                const q = promptOverride || this.copilotPrompt;
                if (!q.trim()) return;

                this.aiModalOpen = true;
                this.copilotModalOpen = false;
                this.aiLoading = true;
                this.aiResult = '';

                const now = new Date().toLocaleDateString('fa-IR');
                this.aiDocMeta = {
                    title: 'گزارش تحلیل راهبردی دستیار هوشمند محیط زیست',
                    docNumber: `DOE-AI-${Math.floor(1000 + Math.random() * 9000)}`,
                    date: now,
                    classification: 'سند مشورتی کارشناسی ارشد',
                    targetProvince: 'ستاد مرکزی',
                    targetNewsTitle: q
                };

                const newsContext = this.news.slice(0, 15).map(n => `• [${n.province} | ${n.category}] ${n.title}`).join('\n');
                const prompt = `
داده‌های پایش میدانی کشور:
${newsContext}

پرسش یا مأموریت رئیس سازمان:
"${q}"

دستورالعمل: تحلیلی جامع، مستند و همراه با سناریوهای اقدام فوری تنظیم فرمایید.
`;

                try {
                    const rawText = await this.callUnifiedAI(prompt);
                    this.aiResult = this.safeMarkdownParse(rawText);
                } catch (err) {
                    this.aiResult = `<div class="p-4 bg-rose-50 text-rose-700 rounded-xl border border-rose-200">❌ ${err.message}</div>`;
                } finally {
                    this.aiLoading = false;
                }
            },

            printDocument() {
                window.print();
            },

            copyDocument() {
                const box = document.getElementById('printable-doc-content');
                if (box) {
                    navigator.clipboard.writeText(box.innerText);
                    alert('✅ متن سند رسمی در کلیپ‌بورد کپی شد.');
                }
            },

            exportToExcel() {
                if (!this.filteredNews.length) {
                    alert('داده‌ای برای خروجی اکسل یافت نشد.');
                    return;
                }
                const headers = ['شناسه', 'عنوان رخداد', 'استان', 'حوزه تخصصی', 'سطح بحران', 'رویکرد رسانه', 'سرمایه زیست‌محیطی', 'خبرگزاری', 'تاریخ انتشار', 'پیوند منبع'];
                const rows = this.filteredNews.map(item => [
                    `"${item.id || ''}"`,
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

                const csv = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `DOE_Monitor_${Date.now()}.csv`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            },

            // ==========================================
            // ۷. نمودارهای هوش تجاری (BI Charts)
            // ==========================================
            renderCharts() {
                if (typeof window.Chart === 'undefined') return;

                const isDark = this.darkMode;
                const textColor = isDark ? '#cbd5e1' : '#334155';
                const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';

                // ۱. نمودار دسته‌بندی موضوعی
                const catCounts = {};
                this.news.forEach(n => { if (n.category) catCounts[n.category] = (catCounts[n.category] || 0) + 1; });
                const ctxCat = document.getElementById('chartCategory');
                if (ctxCat) {
                    if (this.chartInstances.cat) this.chartInstances.cat.destroy();
                    this.chartInstances.cat = new Chart(ctxCat, {
                        type: 'doughnut',
                        data: {
                            labels: Object.keys(catCounts),
                            datasets: [{
                                data: Object.values(catCounts),
                                backgroundColor: ['#ef4444', '#06b6d4', '#f59e0b', '#10b981', '#8b5cf6', '#3b82f6', '#64748b'],
                                borderWidth: 2,
                                borderColor: isDark ? '#1e293b' : '#ffffff'
                            }]
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: { legend: { position: 'bottom', labels: { color: textColor, font: { family: 'Vazirmatn' } } } }
                        }
                    });
                }

                // ۲. نمودار استان‌ها
                const provCounts = {};
                this.news.forEach(n => {
                    if (n.province && n.province !== 'نامشخص' && n.province !== 'ستادی / ملی') {
                        provCounts[n.province] = (provCounts[n.province] || 0) + 1;
                    }
                });
                const topProvs = Object.entries(provCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
                const ctxProv = document.getElementById('chartProvinces');
                if (ctxProv) {
                    if (this.chartInstances.prov) this.chartInstances.prov.destroy();
                    this.chartInstances.prov = new Chart(ctxProv, {
                        type: 'bar',
                        data: {
                            labels: topProvs.map(p => p[0]),
                            datasets: [{ data: topProvs.map(p => p[1]), backgroundColor: '#059669', borderRadius: 6 }]
                        },
                        options: {
                            indexAxis: 'y',
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: { legend: { display: false } },
                            scales: {
                                x: { grid: { color: gridColor }, ticks: { color: textColor } },
                                y: { grid: { display: false }, ticks: { color: textColor, font: { family: 'Vazirmatn' } } }
                            }
                        }
                    });
                }

                // ۳. سرمایه‌های محیط زیستی
                const assetCounts = {};
                this.news.forEach(n => {
                    if (n.environmental_asset && n.environmental_asset !== 'نامشخص') {
                        assetCounts[n.environmental_asset] = (assetCounts[n.environmental_asset] || 0) + 1;
                    }
                });
                const topAssets = Object.entries(assetCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);
                const ctxAsset = document.getElementById('chartAssets');
                if (ctxAsset) {
                    if (this.chartInstances.asset) this.chartInstances.asset.destroy();
                    this.chartInstances.asset = new Chart(ctxAsset, {
                        type: 'bar',
                        data: {
                            labels: topAssets.map(a => a[0]),
                            datasets: [{ data: topAssets.map(a => a[1]), backgroundColor: '#d97706', borderRadius: 6 }]
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: { legend: { display: false } },
                            scales: {
                                x: { grid: { display: false }, ticks: { color: textColor, font: { family: 'Vazirmatn' } } },
                                y: { grid: { color: gridColor }, ticks: { color: textColor } }
                            }
                        }
                    });
                }

                // ۴. رویکرد رسانه‌ها
                const agencyStance = {};
                this.news.forEach(n => {
                    if (!n.agency) return;
                    if (!agencyStance[n.agency]) agencyStance[n.agency] = { crit: 0, neu: 0, pos: 0 };
                    if (n.doe_stance === 'critical_of_doe') agencyStance[n.agency].crit++;
                    else if (n.doe_stance === 'positive_doe') agencyStance[n.agency].pos++;
                    else agencyStance[n.agency].neu++;
                });
                const topAgencies = Object.keys(agencyStance).slice(0, 6);
                const ctxStance = document.getElementById('chartStanceAgency');
                if (ctxStance) {
                    if (this.chartInstances.stance) this.chartInstances.stance.destroy();
                    this.chartInstances.stance = new Chart(ctxStance, {
                        type: 'bar',
                        data: {
                            labels: topAgencies,
                            datasets: [
                                { label: 'انتقادی', data: topAgencies.map(a => agencyStance[a].crit), backgroundColor: '#f43f5e', borderRadius: 4 },
                                { label: 'بی‌طرف', data: topAgencies.map(a => agencyStance[a].neu), backgroundColor: '#94a3b8', borderRadius: 4 },
                                { label: 'مثبت', data: topAgencies.map(a => agencyStance[a].pos), backgroundColor: '#10b981', borderRadius: 4 }
                            ]
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: { legend: { position: 'bottom', labels: { color: textColor, font: { family: 'Vazirmatn' } } } },
                            scales: {
                                x: { stacked: true, grid: { display: false }, ticks: { color: textColor, font: { family: 'Vazirmatn' } } },
                                y: { stacked: true, grid: { color: gridColor }, ticks: { color: textColor } }
                            }
                        }
                    });
                }
            },

            // ==========================================
            // ۸. متغیرهای محاسباتی (Getters)
            // ==========================================
            get topProvincesList() {
                const c = {};
                (this.news || []).forEach(n => {
                    if (n.province && n.province !== 'نامشخص' && n.province !== 'ستادی / ملی') {
                        c[n.province] = (c[n.province] || 0) + 1;
                    }
                });
                return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 10);
            },

            get atlasAssetsStats() {
                const c = {};
                (this.news || []).forEach(n => {
                    if (n.environmental_asset && n.environmental_asset !== 'نامشخص') {
                        c[n.environmental_asset] = (c[n.environmental_asset] || 0) + 1;
                    }
                });
                return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 8);
            },

            get criticalNews() {
                return (this.news || []).filter(n => n.severity === 'critical');
            },

            get criticStanceNews() {
                return (this.news || []).filter(n => n.doe_stance === 'critical_of_doe');
            }
        }));
    }

    // ثبت فوق ایمن کامپوننت جهت جلوگیری از مشکل تداخل لود Alpine
    if (window.Alpine) {
        initCommandCenterComponent();
    } else {
        document.addEventListener('alpine:init', initCommandCenterComponent);
    }
})();

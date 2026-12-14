/**
 * سامانه ملی فرماندهی، دیده‌بانی و هوش مصنوعی محیط زیست ایران
 * DOE Command, Sentinel & AI Intelligence Center (v2.5 Production)
 * 
 * پشتیبانی از هوش مصنوعی Groq (با موتور Llama 3.3 70B و کشف خودکار مدل)، GitHub Models، OpenRouter و Gemini
 */

const DEFAULT_GROQ_KEY_PARTS = [
    "gsk_lgWZbScP8x",
    "CbGYhC4fKYWGdyb3",
    "FYRcR2GsQBuJ0Je",
    "QO3nN9QT9PD"
];

function getDefaultGroqKey() {
    return DEFAULT_GROQ_KEY_PARTS.join('');
}

const DEFAULT_CATEGORY_META = {
    "air_industry": { "fa": "آلودگی هوا و صنایع آلاینده", "color": "rose", "icon": "wind" },
    "water_wetland": { "fa": "بحران آب، تالاب‌ها و فرونشست", "color": "sky", "icon": "droplets" },
    "natural_wildlife": { "fa": "تنوع زیستی، حیات‌وحش و مناطق ۴گانه", "color": "emerald", "icon": "trees" },
    "human_waste": { "fa": "پسماند، خاک و مخاطرات انسانی", "color": "amber", "icon": "trash-2" },
    "marine": { "fa": "محیط زیست دریایی و سواحل", "color": "cyan", "icon": "waves" },
    "general_doe": { "fa": "حکمرانی، اخبار عمومی و ستادی", "color": "slate", "icon": "shield" }
};

window._cachedGroqModel = null;

async function discoverGroqModel(apiKey) {
    if (window._cachedGroqModel) return window._cachedGroqModel;
    try {
        const resp = await fetch('https://api.groq.com/openai/v1/models', {
            headers: { 'Authorization': `Bearer ${apiKey}` }
        });
        if (resp.ok) {
            const data = await resp.json();
            const modelIds = (data.data || []).map(m => m.id);
            const preferences = [
                'llama-3.3-70b-versatile',
                'llama3-70b-8192',
                'deepseek-r1-distill-llama-70b',
                'mixtral-8x7b-32768',
                'gemma2-9b-it',
                'llama3-8b-8192'
            ];
            for (const pref of preferences) {
                if (modelIds.includes(pref)) {
                    window._cachedGroqModel = pref;
                    return pref;
                }
            }
            if (modelIds.length > 0) {
                window._cachedGroqModel = modelIds[0];
                return modelIds[0];
            }
        }
    } catch (e) {
        console.warn('Groq model discovery fallback:', e);
    }
    return 'llama-3.3-70b-versatile';
}

function doeCommandApp() {
    return {
        data: {
            schema_version: "7.0",
            last_updated: "در حال بارگذاری اطلاعات...",
            category_meta: DEFAULT_CATEGORY_META,
            statistics: {
                total_scanned: 0,
                environmental_matched: 0,
                critical_count: 0,
                warning_count: 0,
                normal_count: 0,
                last_24h: 0,
                criticism_rate: 0,
                defcon_level: 3
            },
            news: []
        },

        loading: true,
        error: null,
        activeTab: 'command',
        darkMode: localStorage.getItem('doe_theme') === 'dark',

        // فیلترهای همزمان ۷ گانه
        selectedCategory: 'all',
        selectedProvince: 'all',
        selectedStance: 'all',
        selectedImpact: 'all',
        selectedCrisis: 'all',
        selectedSource: 'all',
        searchQuery: '',

        charts: {},

        // مودال هوش مصنوعی برای بولتن و دستورات استانی
        aiModal: {
            open: false,
            title: '',
            subtitle: '',
            content: '',
            loading: false,
            error: null
        },

        // دستیار مشاور هوشمند (کوپایلوت)
        copilotModal: {
            open: false,
            isExpanded: false,
            loading: false,
            userInput: '',
            chatHistory: [
                {
                    role: 'assistant',
                    text: 'درود جناب آقای دکتر. من دستیار هوشمند، تحلیل‌گر داده‌های محیط‌زیستی و مشاور راهبردی شما هستم. کلیه اخبار پایش‌شده ۲۴ ساعت اخیر کشور در حافظه من تحلیل شده است. چه کمکی از دست من برای مدیریت بحران یا تصمیم‌گیری‌های امروز برمی‌آید؟'
                }
            ]
        },

        // مودال تنظیم کلید API اختصاصی
        apiKeyModal: {
            open: false,
            tempKey: '',
            savedMessage: ''
        },

        async initApp() {
            if (this.darkMode) {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }

            await this.fetchData();

            this.$watch('activeTab', (tab) => {
                if (tab === 'bi') {
                    this.$nextTick(() => this.initCharts());
                }
                this.$nextTick(() => {
                    if (window.lucide) window.lucide.createIcons();
                });
            });

            this.$watch('filteredNews', () => {
                if (this.activeTab === 'bi') {
                    this.$nextTick(() => this.initCharts());
                }
                this.$nextTick(() => {
                    if (window.lucide) window.lucide.createIcons();
                });
            });

            this.$nextTick(() => {
                if (window.lucide) window.lucide.createIcons();
            });
        },

        getActiveApiKey() {
            const customKey = localStorage.getItem('doe_gemini_api_key_v5') || localStorage.getItem('doe_gemini_api_key_v4');
            if (customKey && customKey.trim().length > 5) {
                return customKey.trim();
            }
            return getDefaultGroqKey();
        },

        openApiKeyModal() {
            const current = localStorage.getItem('doe_gemini_api_key_v5') || localStorage.getItem('doe_gemini_api_key_v4') || '';
            this.apiKeyModal.tempKey = current;
            this.apiKeyModal.savedMessage = '';
            this.apiKeyModal.open = true;
        },

        saveApiKey() {
            if (this.apiKeyModal.tempKey && this.apiKeyModal.tempKey.trim()) {
                localStorage.setItem('doe_gemini_api_key_v5', this.apiKeyModal.tempKey.trim());
                this.apiKeyModal.savedMessage = 'کلید با موفقیت در مرورگر ذخیره شد.';
            } else {
                localStorage.removeItem('doe_gemini_api_key_v5');
                localStorage.removeItem('doe_gemini_api_key_v4');
                this.apiKeyModal.savedMessage = 'کلید اختصاصی حذف شد. سیستم به کلید پیش‌فرض متصل گردید.';
            }
            window._cachedGroqModel = null;
            setTimeout(() => {
                this.apiKeyModal.open = false;
                this.apiKeyModal.savedMessage = '';
            }, 1200);
        },

        toggleDarkMode() {
            this.darkMode = !this.darkMode;
            localStorage.setItem('doe_theme', this.darkMode ? 'dark' : 'light');
            if (this.darkMode) {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }
            if (this.activeTab === 'bi') {
                this.$nextTick(() => this.initCharts());
            }
        },

        async fetchData() {
            this.loading = true;
            this.error = null;
            try {
                const bust = new Date().getTime();
                const res = await fetch(`news_data.json?v=${bust}`);
                if (!res.ok) throw new Error(`خطا در بارگذاری داده‌ها: کد وضعیت ${res.status}`);
                const payload = await res.json();

                const newsItems = Array.isArray(payload.news) ? payload.news : (Array.isArray(payload.articles) ? payload.articles : []);

                this.data = {
                    schema_version: payload.schema_version || "7.0",
                    last_updated: payload.last_updated || "نامشخص",
                    category_meta: payload.category_meta || DEFAULT_CATEGORY_META,
                    statistics: payload.statistics || {
                        total_scanned: 0,
                        environmental_matched: newsItems.length,
                        critical_count: newsItems.filter(n => (n.crisis_score || 0) >= 80).length,
                        warning_count: newsItems.filter(n => (n.crisis_score || 0) >= 40 && (n.crisis_score || 0) < 80).length,
                        normal_count: newsItems.filter(n => (n.crisis_score || 0) < 40).length,
                        last_24h: newsItems.length,
                        criticism_rate: 0,
                        defcon_level: 3
                    },
                    news: newsItems
                };
            } catch (err) {
                console.error(err);
                this.error = 'امکان دریافت بسته داده‌های محیط زیست وجود ندارد. لطفاً ارتباط اینترنت را بررسی فرمایید.';
            } finally {
                this.loading = false;
                this.$nextTick(() => {
                    if (window.lucide) window.lucide.createIcons();
                });
            }
        },

        get filteredNews() {
            if (!this.data.news || !Array.isArray(this.data.news)) return [];

            return this.data.news.filter(item => {
                if (this.selectedCategory !== 'all' && item.category !== this.selectedCategory) return false;
                if (this.selectedProvince !== 'all' && item.province !== this.selectedProvince) return false;
                if (this.selectedStance !== 'all' && item.stance !== this.selectedStance) return false;
                if (this.selectedImpact !== 'all' && item.impact_level !== this.selectedImpact) return false;

                if (this.selectedCrisis !== 'all') {
                    const score = item.crisis_score || 0;
                    if (this.selectedCrisis === 'critical' && score < 80) return false;
                    if (this.selectedCrisis === 'warning' && (score < 40 || score >= 80)) return false;
                    if (this.selectedCrisis === 'normal' && score >= 40) return false;
                }

                if (this.selectedSource !== 'all' && item.source !== this.selectedSource) return false;

                if (this.searchQuery && this.searchQuery.trim() !== '') {
                    const q = this.searchQuery.trim().toLowerCase();
                    const titleMatch = (item.title || '').toLowerCase().includes(q);
                    const summaryMatch = (item.summary || '').toLowerCase().includes(q);
                    const provinceMatch = (item.province || '').toLowerCase().includes(q);
                    const assetMatch = (item.strategic_asset || '').toLowerCase().includes(q);
                    if (!titleMatch && !summaryMatch && !provinceMatch && !assetMatch) return false;
                }

                return true;
            });
        },

        get criticalAlerts() {
            return (this.data.news || []).filter(item => (item.crisis_score || 0) >= 80);
        },

        get activeDefconLevel() {
            const list = this.data.news || [];
            if (!list.length) return 5;
            const crit = list.filter(n => (n.crisis_score || 0) >= 80).length;
            const warn = list.filter(n => (n.crisis_score || 0) >= 50 && (n.crisis_score || 0) < 80).length;
            if (crit >= 4) return 1;
            if (crit >= 2 || (crit >= 1 && warn >= 3)) return 2;
            if (crit >= 1 || warn >= 4) return 3;
            if (warn >= 1) return 4;
            return 5;
        },

        get activeDefconBadge() {
            const lvl = this.activeDefconLevel;
            const defcons = {
                1: { text: 'سطح ۱ — آماده‌باش اضطراری فوق‌العاده', color: 'bg-red-600 text-white animate-pulse', border: 'border-red-500' },
                2: { text: 'سطح ۲ — هشدار قرمز زیست‌محیطی', color: 'bg-rose-600 text-white', border: 'border-rose-500' },
                3: { text: 'سطح ۳ — وضعیت زرد / پایش حساس', color: 'bg-amber-500 text-slate-950 font-black', border: 'border-amber-400' },
                4: { text: 'سطح ۴ — مراقبت راهبردی معمول', color: 'bg-emerald-600 text-white', border: 'border-emerald-500' },
                5: { text: 'سطح ۵ — وضعیت پایدار و آرام', color: 'bg-sky-600 text-white', border: 'border-sky-500' }
            };
            return defcons[lvl] || defcons[3];
        },

        get criticismRate() {
            const list = this.data.news || [];
            if (!list.length) return 0;
            const neg = list.filter(n => n.stance === 'انتقادی' || n.stance === 'بحرانی').length;
            return Math.round((neg / list.length) * 100);
        },

        get topProvinces() {
            const counts = {};
            (this.data.news || []).forEach(n => {
                const p = n.province || 'سراسری / ملی';
                counts[p] = (counts[p] || 0) + 1;
            });
            return Object.entries(counts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([name, count]) => ({ name, count }));
        },

        get topSources() {
            const counts = {};
            (this.data.news || []).forEach(n => {
                const s = n.source || 'نامشخص';
                counts[s] = (counts[s] || 0) + 1;
            });
            return Object.entries(counts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([name, count]) => ({ name, count }));
        },

        getProvincesList() {
            const set = new Set();
            (this.data.news || []).forEach(n => {
                if (n.province) set.add(n.province);
            });
            return Array.from(set).sort();
        },

        getSourcesList() {
            const set = new Set();
            (this.data.news || []).forEach(n => {
                if (n.source) set.add(n.source);
            });
            return Array.from(set).sort();
        },

        getCategoryBadge(catKey) {
            const meta = (this.data.category_meta && this.data.category_meta[catKey]) || DEFAULT_CATEGORY_META[catKey] || { fa: catKey, color: 'slate', icon: 'tag' };
            return meta;
        },

        getCrisisColor(score) {
            if (score >= 80) return 'text-red-600 bg-red-500/10 border-red-500/30';
            if (score >= 40) return 'text-amber-500 bg-amber-500/10 border-amber-500/30';
            return 'text-emerald-500 bg-emerald-500/10 border-emerald-500/30';
        },

        exportCSV() {
            const list = this.filteredNews;
            if (!list.length) {
                alert('داده‌ای برای خروجی اکسل در فیلتر جاری وجود ندارد.');
                return;
            }
            const headers = ['کد خبر', 'عنوان', 'خبرگزاری', 'استان', 'کلان‌دسته', 'ضریب بحران', 'موضع‌گیری', 'سطح تأثیر', 'سرمایه راهبردی', 'تاریخ و ساعت', 'پیوند منبع'];
            const rows = list.map(item => [
                `"${item.id || ''}"`,
                `"${(item.title || '').replace(/"/g, '""')}"`,
                `"${item.source || ''}"`,
                `"${item.province || 'سراسری'}"`,
                `"${(this.data.category_meta[item.category]?.fa || item.category || '')}"`,
                item.crisis_score || 0,
                `"${item.stance || ''}"`,
                `"${item.impact_level || ''}"`,
                `"${(item.strategic_asset || '').replace(/"/g, '""')}"`,
                `"${item.datetime || ''}"`,
                `"${item.link || ''}"`
            ]);

            const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\r\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            link.setAttribute('download', `DOE_Intelligence_Report_${new Date().toISOString().slice(0,10)}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        },

        // اتصال به موتورهای هوش مصنوعی
        async callGeminiAPI(userPrompt, systemInstruction = '') {
            const apiKey = this.getActiveApiKey();
            if (!apiKey) {
                throw new Error('کلید هوش مصنوعی تعریف نشده است.');
            }

            const sys = systemInstruction || 'شما مغز متفکر راهبردی، دستیار اجرایی و مشاور عالی معاون رئیس‌جمهور و رئیس سازمان حفاظت محیط زیست جمهوری اسلامی ایران هستید. لحن شما باید رسمی، قاطع، علمی، مبتنی بر اسناد بالادستی و سیاست‌های کلان محیط زیست نظام باشد.';

            // ۱. کلید Groq
            if (apiKey.startsWith('gsk_')) {
                return await this.callGroqAPI(apiKey, sys, userPrompt);
            }

            // ۲. کلید GitHub Models
            if (apiKey.startsWith('ghp_') || apiKey.startsWith('github_pat_')) {
                return await this.callGitHubModelsAPI(apiKey, sys, userPrompt);
            }

            // ۳. کلید OpenRouter
            if (apiKey.startsWith('sk-or-')) {
                return await this.callOpenRouterAPI(apiKey, sys, userPrompt);
            }

            // ۴. کلید پیش‌فرض Google Gemini
            return await this.callGoogleGeminiAPI(apiKey, sys, userPrompt);
        },

        async callGroqAPI(apiKey, systemPrompt, userPrompt) {
            const discovered = await discoverGroqModel(apiKey);
            const candidateModels = [
                discovered,
                'llama-3.3-70b-versatile',
                'llama3-70b-8192',
                'deepseek-r1-distill-llama-70b',
                'mixtral-8x7b-32768',
                'gemma2-9b-it',
                'llama3-8b-8192'
            ];
            const modelList = Array.from(new Set(candidateModels.filter(Boolean)));

            let lastErr = null;
            for (const model of modelList) {
                try {
                    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${apiKey}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            model: model,
                            messages: [
                                { role: 'system', content: systemPrompt },
                                { role: 'user', content: userPrompt }
                            ],
                            temperature: 0.3,
                            max_tokens: 3000
                        })
                    });

                    if (response.ok) {
                        const data = await response.json();
                        const result = data.choices?.[0]?.message?.content;
                        if (result) {
                            window._cachedGroqModel = model;
                            return result;
                        }
                    }

                    const errJson = await response.json().catch(() => ({}));
                    const errMsg = errJson?.error?.message || response.statusText;
                    lastErr = new Error(`Groq [${model}]: ${errMsg}`);
                } catch (e) {
                    lastErr = e;
                }
            }
            throw lastErr || new Error('خطا در برقراری ارتباط با مدل‌های هوش مصنوعی Groq.');
        },

        async callGitHubModelsAPI(apiKey, systemPrompt, userPrompt) {
            const models = ['Meta-Llama-3.3-70B-Instruct', 'gpt-4o-mini', 'meta-llama-3.3-70b-instruct'];
            let lastErr = null;
            for (const model of models) {
                try {
                    const response = await fetch('https://models.inference.ai.azure.com/chat/completions', {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${apiKey}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            model: model,
                            messages: [
                                { role: 'system', content: systemPrompt },
                                { role: 'user', content: userPrompt }
                            ],
                            temperature: 0.3,
                            max_tokens: 3000
                        })
                    });
                    if (response.ok) {
                        const data = await response.json();
                        return data.choices?.[0]?.message?.content;
                    }
                    const err = await response.json().catch(() => ({}));
                    lastErr = new Error(`GitHub Models: ${err.error?.message || response.statusText}`);
                } catch (e) {
                    lastErr = e;
                }
            }
            throw lastErr || new Error('خطا در GitHub Models');
        },

        async callOpenRouterAPI(apiKey, systemPrompt, userPrompt) {
            const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'HTTP-Referer': window.location.origin || 'https://doe.ir',
                    'X-Title': 'Iran DOE Command Sentinel',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: 'meta-llama/llama-3.3-70b-instruct:free',
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt }
                    ],
                    temperature: 0.3,
                    max_tokens: 3000
                })
            });
            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(`OpenRouter: ${err.error?.message || response.statusText}`);
            }
            const data = await response.json();
            return data.choices?.[0]?.message?.content;
        },

        async callGoogleGeminiAPI(apiKey, systemPrompt, userPrompt) {
            const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
            let lastErr = null;
            for (const model of models) {
                try {
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
                    const res = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: `${systemPrompt}\n\n---\n${userPrompt}` }] }],
                            generationConfig: { temperature: 0.3, maxOutputTokens: 3000 }
                        })
                    });
                    if (res.ok) {
                        const data = await res.json();
                        return data.candidates?.[0]?.content?.parts?.[0]?.text;
                    }
                    const err = await res.json().catch(() => ({}));
                    lastErr = new Error(`Gemini [${model}]: ${err.error?.message || res.statusText}`);
                } catch (e) {
                    lastErr = e;
                }
            }
            throw lastErr || new Error('خطا در برقراری ارتباط با سرور گوگل جمینای.');
        },

        // ۱. تولید بولتن محرمانه هیئت دولت
        async generateCabinetBulletin() {
            this.aiModal.open = true;
            this.aiModal.loading = true;
            this.aiModal.error = null;
            this.aiModal.title = 'بولتن محرمانه ۲۴ ساعته — ویژه هیئت دولت';
            this.aiModal.subtitle = 'تحلیل وضعیت کلان زیست‌محیطی کشور جهت ارائه در جلسه هیئت وزیران';
            this.aiModal.content = '';

            try {
                const criticalArticles = (this.data.news || [])
                    .slice(0, 15)
                    .map(a => `• [${a.province || 'ملی'}] (${a.category}) ${a.title} - ضریب بحران: ${a.crisis_score}% - موضع: ${a.stance}\n  خلاصه: ${a.summary}`)
                    .join('\n\n');

                const prompt = `
شما دبیر اتاق وضعیت و مشاور ارشد معاون رئیس‌جمهور و رئیس سازمان حفاظت محیط زیست ایران هستید.
لطفاً بر اساس بسته اطلاعاتی پایش‌شده زیر، یک «بولتن محرمانه و راهبردی ۲۴ ساعته ویژه جلسه هیئت دولت» با ساختار استاندارد زیر به زبان فارسی بنویسید:

اطلاعات پایشی ۲۴ ساعت اخیر:
${criticalArticles}

ساختار مورد انتظار:
۱. 🔴 خلاصه مدیریتی و کانون‌های بحرانی کشور (Hotspots) در ۲۴ ساعت گذشته.
۲. 📊 تحلیل آماری و توزیع بحران‌ها بر اساس استان‌ها و حوزه‌های پنج‌گانه (هوا، آب، پسماند، تنوع زیستی، سواحل).
۳. ⚠️ موارد حائز اهمیت ویژه و نیازمند هماهنگی بین‌دستگاهی با سایر وزارتخانه‌ها (وزارت نیرو، صمت، نفت، جهاد کشاورزی و کشور).
۴. 🛡️ بسته پیشنهادات فوری و تصمیمات کلیدی پیشنهادی ریاست سازمان جهت تصویب در هیئت وزیران.

لحن باید کاملاً اداری، راهبردی، مقتدر و مستند باشد.
`;

                const res = await this.callGeminiAPI(prompt);
                this.aiModal.content = res;
            } catch (err) {
                console.error(err);
                this.aiModal.error = `خطا در فراخوانی هوش مصنوعی: ${err.message || 'عدم دسترسی به سرور'}`;
            } finally {
                this.aiModal.loading = false;
            }
        },

        // ۲. صدور دستور فوری استانی
        async generateProvincialOrder(article) {
            this.aiModal.open = true;
            this.aiModal.loading = true;
            this.aiModal.error = null;
            const prov = article.province && article.province !== 'سراسری / ملی' ? article.province : 'مربوطه';
            this.aiModal.title = `دستور فوری به مدیرکل محیط زیست استان ${prov}`;
            this.aiModal.subtitle = `پیرو رخداد: ${article.title}`;
            this.aiModal.content = '';

            try {
                const prompt = `
شما رئیس سازمان حفاظت محیط زیست کشور هستید. بر اساس گزارش واصله زیر، یک «دستور اداری فوری، الزام‌آور و عملیاتی با طبقه‌بندی محرمانه/آنی» خطاب به مدیرکل حفاظت محیط زیست استان ${prov} با ساختار رسمی سربرگ ریاست سازمان تدوین نمایید.

مشخصات رخداد:
عنوان: ${article.title}
استان: ${article.province || 'سراسری'}
سرمایه راهبردی درگیر: ${article.strategic_asset || 'محیط زیست منطقه'}
ضریب بحران: ${article.crisis_score}%
خلاصه گزارش: ${article.summary}
منبع خبر: ${article.source}

بخش‌های ابلاغیه:
۱. شرح مختصر رخداد و تخلف/بحران محرز زیست‌محیطی.
۲. مأموریت‌های آنی و ضربتی اداره‌کل استان (اعزام تیم کارشناسی، توقف فعالیت منبع آلاینده، برخورد قضایی، پایش میدانی).
۳. ضرب‌الاجل زمانی قطعی (مثلاً ۲۴ الی ۴۸ ساعت) جهت ارسال گزارش مکتوب اقدامات به حوزه ریاست سازمان.
۴. هشدار در خصوص مسئولیت مستقیم شخص مدیرکل استان در صورت هرگونه اهمال یا تأخیر.
`;

                const res = await this.callGeminiAPI(prompt);
                this.aiModal.content = res;
            } catch (err) {
                console.error(err);
                this.aiModal.error = `خطا در فراخوانی هوش مصنوعی: ${err.message || 'عدم دسترسی به سرور'}`;
            } finally {
                this.aiModal.loading = false;
            }
        },

        // ۳. تدوین جوابیه و واکنش رسانه‌ای
        async generateMediaResponse(article) {
            this.aiModal.open = true;
            this.aiModal.loading = true;
            this.aiModal.error = null;
            this.aiModal.title = `تدوین جوابیه رسمی و شفاف‌سازی رسانه‌ای`;
            this.aiModal.subtitle = `در پاسخ به خبر منتشره توسط ${article.source || 'رسانه‌ها'}`;
            this.aiModal.content = '';

            try {
                const prompt = `
شما سخنگو و مدیرکل روابط عمومی و امور رسانه سازمان حفاظت محیط زیست کشور هستید. با توجه به خبر/انتقاد منتشره زیر، یک «بیانیه رسمی و جوابیه مستدل، روشنگرانه و بدون سوگیری» جهت انتشار در رسانه‌ها و خبرگزاری ${article.source || ''} تدوین نمایید:

عنوان خبر: ${article.title}
رسانه: ${article.source}
موضع خبر: ${article.stance}
خلاصه گزارش: ${article.summary}
سرمایه زیست‌محیطی: ${article.strategic_asset || 'عمومی'}

محورهای جوابیه:
۱. تبیین رویکرد شفاف و مسئولانه سازمان حفاظت محیط زیست در قبال افکار عمومی و اصحاب رسانه.
۲. تشریح اقدامات فنی، میدانی و قانونی صورت‌گرفته تاکنون توسط یگان حفاظت و کارشناسان سازمان.
۳. اصلاح و تصحیح بخش‌های نادرست یا اغراق‌آمیز گزارش با ارائه فکت‌های علمی و داده‌های دقیق.
۴. اعلام تعهد سازمان به حفظ حقوق عامه در حوزه محیط زیست و خطوط قرمز کشور.
`;

                const res = await this.callGeminiAPI(prompt);
                this.aiModal.content = res;
            } catch (err) {
                console.error(err);
                this.aiModal.error = `خطا در فراخوانی هوش مصنوعی: ${err.message || 'عدم دسترسی به سرور'}`;
            } finally {
                this.aiModal.loading = false;
            }
        },

        // ۴. کوپایلوت و دستیار هوشمند مشاور
        openCopilot() {
            this.copilotModal.open = true;
            this.$nextTick(() => {
                const box = document.getElementById('copilot-chat-box');
                if (box) box.scrollTop = box.scrollHeight;
                if (window.lucide) window.lucide.createIcons();
            });
        },

        async sendCopilotPrompt() {
            const query = this.copilotModal.userInput.trim();
            if (!query || this.copilotModal.loading) return;

            this.copilotModal.chatHistory.push({ role: 'user', text: query });
            this.copilotModal.userInput = '';
            this.copilotModal.loading = true;

            this.$nextTick(() => {
                const box = document.getElementById('copilot-chat-box');
                if (box) box.scrollTop = box.scrollHeight;
            });

            try {
                const summaryOfEvents = (this.data.news || [])
                    .slice(0, 20)
                    .map(a => `[${a.province || 'ملی'}] ${a.title} (${a.category}, بحران:${a.crisis_score}%)`)
                    .join('\n');

                const systemInstruction = `
شما مشاور عالی هوشمند، ژنرال تصمیم‌یار و تحلیل‌گر ارشد حوزه ریاست سازمان حفاظت محیط زیست هستید.
آخرین وقایع زیست‌محیطی کشور عبارتند از:
${summaryOfEvents}

به پرسش رئیس سازمان مستدل، حرفه‌ای، واقع‌بینانه و راهبردی پاسخ دهید. از کلی‌گویی پرهیز کنید.
`;

                const res = await this.callGeminiAPI(query, systemInstruction);
                this.copilotModal.chatHistory.push({ role: 'assistant', text: res });
            } catch (err) {
                this.copilotModal.chatHistory.push({
                    role: 'assistant',
                    text: `⚠️ متأسفانه در دریافت پاسخ از هوش مصنوعی خطایی رخ داد: ${err.message || 'عدم دسترسی به شبکه'}`
                });
            } finally {
                this.copilotModal.loading = false;
                this.$nextTick(() => {
                    const box = document.getElementById('copilot-chat-box');
                    if (box) box.scrollTop = box.scrollHeight;
                    if (window.lucide) window.lucide.createIcons();
                });
            }
        },

        renderMarkdown(text) {
            if (!text) return '';
            if (window.marked && typeof window.marked.parse === 'function') {
                return window.marked.parse(text);
            }
            return text.replace(/\n/g, '<br>');
        },

        // رسم نمودارهای ۴گانه BI با Chart.js
        initCharts() {
            if (typeof Chart === 'undefined') return;

            const isDark = this.darkMode;
            const textColor = isDark ? '#cbd5e1' : '#334155';
            const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';

            Chart.defaults.color = textColor;
            Chart.defaults.font.family = 'Vazirmatn, sans-serif';

            // ۱. نمودار دسته‌بندی موضوعی
            const ctxCat = document.getElementById('chartCategory');
            if (ctxCat) {
                if (this.charts.cat) this.charts.cat.destroy();
                const counts = {};
                (this.filteredNews || []).forEach(n => {
                    counts[n.category] = (counts[n.category] || 0) + 1;
                });
                const labels = Object.keys(counts).map(k => this.data.category_meta[k]?.fa || k);
                const values = Object.values(counts);

                this.charts.cat = new Chart(ctxCat, {
                    type: 'doughnut',
                    data: {
                        labels: labels.length ? labels : ['داده‌ای نیست'],
                        datasets: [{
                            data: values.length ? values : [1],
                            backgroundColor: ['#f43f5e', '#0284c7', '#10b981', '#f59e0b', '#06b6d4', '#64748b']
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } }
                        }
                    }
                });
            }

            // ۲. توزیع استانی بحران‌ها
            const ctxProv = document.getElementById('chartProvince');
            if (ctxProv) {
                if (this.charts.prov) this.charts.prov.destroy();
                const top5 = this.topProvinces;
                this.charts.prov = new Chart(ctxProv, {
                    type: 'bar',
                    data: {
                        labels: top5.map(t => t.name),
                        datasets: [{
                            label: 'تعداد اخبار واصله',
                            data: top5.map(t => t.count),
                            backgroundColor: '#0284c7',
                            borderRadius: 6
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        scales: {
                            y: { grid: { color: gridColor }, ticks: { stepSize: 1 } },
                            x: { grid: { display: false } }
                        },
                        plugins: { legend: { display: false } }
                    }
                });
            }

            // ۳. تحلیل موضع‌گیری و سنتیمنت
            const ctxStance = document.getElementById('chartStance');
            if (ctxStance) {
                if (this.charts.stance) this.charts.stance.destroy();
                const stanceCounts = { 'انتقادی': 0, 'بحرانی': 0, 'خنثی': 0, 'مثبت/امیدبخش': 0 };
                (this.filteredNews || []).forEach(n => {
                    if (stanceCounts[n.stance] !== undefined) stanceCounts[n.stance]++;
                });

                this.charts.stance = new Chart(ctxStance, {
                    type: 'polarArea',
                    data: {
                        labels: Object.keys(stanceCounts),
                        datasets: [{
                            data: Object.values(stanceCounts),
                            backgroundColor: ['#f59e0b', '#ef4444', '#94a3b8', '#10b981']
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } }
                        },
                        scales: { r: { grid: { color: gridColor }, ticks: { display: false } } }
                    }
                });
            }

            // ۴. سهم خبرگزاری‌ها در پایش
            const ctxSource = document.getElementById('chartSource');
            if (ctxSource) {
                if (this.charts.source) this.charts.source.destroy();
                const topS = this.topSources;
                this.charts.source = new Chart(ctxSource, {
                    type: 'bar',
                    indexAxis: 'y',
                    data: {
                        labels: topS.map(t => t.name),
                        datasets: [{
                            label: 'تعداد خبر',
                            data: topS.map(t => t.count),
                            backgroundColor: '#10b981',
                            borderRadius: 6
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        scales: {
                            x: { grid: { color: gridColor }, ticks: { stepSize: 1 } },
                            y: { grid: { display: false } }
                        },
                        plugins: { legend: { display: false } }
                    }
                });
            }
        }
    };
}

// ثبت سراسری در Window و Alpine
window.doeCommandApp = doeCommandApp;

document.addEventListener('alpine:init', () => {
    if (window.Alpine) {
        window.Alpine.data('doeCommandApp', doeCommandApp);
    }
});

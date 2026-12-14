#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
سامانه ملی فرماندهی محیط زیست ایران | موتور رصد نسخه 2.0
تغییرات: فقط 9 فید تخصصی + فیلتر سخت‌گیرانه 4 مرحله‌ای + اصلاح استان تهران
"""

from __future__ import annotations
import calendar, email.utils, hashlib, json, logging, os, re, sys, time
from collections import Counter
from datetime import datetime
from typing import Any, Dict, List, Optional, Set, Tuple
import feedparser, jdatetime, pytz, requests
from bs4 import BeautifulSoup
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

SCHEMA_VERSION: str = "7.0"
OUTPUT_FILE: str = "news_data.json"
MAX_ARTICLES: int = 150
SUMMARY_MAX_LEN: int = 320
HTTP_TIMEOUT: int = 15
HTTP_RETRIES: int = 2
USER_AGENT: str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/122.0.0.0 Safari/537.36 DOE-Monitor/7.0"
TEHRAN_TZ = pytz.timezone("Asia/Tehran")

logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)-7s | %(message)s", datefmt="%Y-%m-%d %H:%M:%S")
logger = logging.getLogger("DOE-Agent-v2")

# --- فقط 9 فید تخصصی مورد تایید شما ---
RSS_SOURCES: List[Dict[str, str]] = [
    {"agency": "ایرنا", "section": "محیط زیست", "url": "https://www.irna.ir/rss/tp/32"},
    {"agency": "مهر", "section": "محیط زیست", "url": "https://www.mehrnews.com/rss/tp/64"},
    {"agency": "همشهری", "section": "محیط زیست", "url": "https://www.hamshahrionline.ir/rss/tp/584"},
    {"agency": "خبرآنلاین", "section": "محیط زیست", "url": "https://www.khabaronline.ir/rss/tp/44"},
    {"agency": "اطلاعات", "section": "محیط زیست", "url": "https://www.ettelaat.com/rss/tp/65"},
    {"agency": "ایمنا", "section": "محیط زیست", "url": "https://www.imna.ir/rss/tp/153"},
    {"agency": "باشگاه خبرنگاران", "section": "محیط زیست", "url": "https://yjc.ir/fa/rss/5/74"},
    {"agency": "صداوسیما", "section": "محیط زیست", "url": "https://www.iribnews.ir/fa/rss/7/39"},
    {"agency": "راز بقا", "section": "حیات وحش", "url": "https://razebaghaa.ir/fa/rss/7"},
]

CATEGORY_META: Dict[str, Dict[str, str]] = {
    "human_env": {"label": "معاونت محیط زیست انسانی", "color": "#ef4444", "bg": "#fef2f2"},
    "natural_env": {"label": "معاونت محیط زیست طبیعی و تنوع زیستی", "color": "#10b981", "bg": "#ecfdf5"},
    "marine_env": {"label": "معاونت محیط زیست دریایی و تالاب‌ها", "color": "#0ea5e9", "bg": "#f0f9ff"},
    "protection_legal": {"label": "یگان حفاظت، حقوقی و امور مجلس", "color": "#f59e0b", "bg": "#fffbeb"},
    "education_governance": {"label": "ستاد ریاست، آموزش و مشارکت‌های مردمی", "color": "#8b5cf6", "bg": "#f5f3ff"},
}

# کلیدواژه‌ها - کلمات تک‌حرفی گمراه‌کننده مثل کاپ، کربن، بنزین، کنوانسیون حذف شد
CATEGORY_KEYWORDS: Dict[str, List[str]] = {
    "human_env": ["آلودگی هوا","شاخص کیفی هوا","شاخص هوا","ذرات معلق","مازوت","مازوت سوزی","سوخت مازوت","وارونگی دما","اینورژن","پسماند","زباله","دفن پسماند","زباله سوز","شیرابه","پساب","فاضلاب","آلایندگی","صنایع آلاینده","معاینه فنی","خودروهای فرسوده","کیفیت بنزین","بنزین یورو","گوگرد","یورو ۴","ریزگرد","گرد و غبار","طوفان گرد و خاک","کانون گرد و غبار","هوای ناسالم","هوای پاک","قانون هوای پاک","آلودگی صوتی","آلودگی خاک","فلزات سنگین","پتروشیمی","پالایشگاه","نیروگاه آلاینده","کارخانه سیمان","صنعت فولاد","امحای پسماند","شبکه فاضلاب","تصفیه خانه فاضلاب"],
    "natural_env": ["حیات وحش","تنوع زیستی","پارک ملی","منطقه حفاظت شده","پناهگاه حیات وحش","اثر طبیعی ملی","منطقه شکار ممنوع","پلنگ","یوزپلنگ","یوز ایرانی","خرس قهوه ای","خرس سیاه","گوزن زرد","مرال","شوکا","قوچ","میش","جبیر","آهو","پرندگان مهاجر","فلامینگو","درنا","هوبره","عقاب","جنگل","مرتع","جنگل های هیرکانی","جنگل های زاگرس","بلوط","درختکاری","فرسایش خاک","فرونشست","فرونشست زمین","بیابان زایی","منابع طبیعی","آتش سوزی جنگل","حریق جنگل","حریق مراتع","انقراض","گونه در خطر","تیمار حیات وحش","رهاسازی","سرشماری حیات وحش","طاعون نشخوارکنندگان","آنفولانزای فوق حاد","دوربین تله ای","زیستگاه"],
    "marine_env": ["تالاب","دریاچه","حقابه","دریای خزر","خلیج فارس","دریای عمان","دریاچه ارومیه","تالاب انزلی","هورالعظیم","هامون","گاوخونی","شادگان","پریشان","میانکاله","گمیشان","بختگان","مهارلو","زریوار","اکوسیستم دریایی","آلودگی نفتی","لکه نفتی","کشند قرمز","مرجان","سواحل","حریم دریا","فک خزری","لاک پشت دریایی","خشکسالی","تنش آبی","بحران آب","سدسازی","انتقال آب","شیرین سازی آب","آبخوان","سفره آب زیرزمینی","احیای تالاب","ستاد احیای دریاچه ارومیه","ذخیره سد","پرشدگی سد","رهاسازی آب","حقابه زیست محیطی"],
    "protection_legal": ["یگان حفاظت","محیط بان","محیطبان","پاسگاه محیط بانی","شکارچی","شکار غیرمجاز","شکارچیان متخلف","صید غیرمجاز","سلاح شکاری","لاشه شکار","قاچاق حیات وحش","قاچاق چوب","قطع درختان","کوره زغال","زمین خواری","کوه خواری","تصرف اراضی","تخریب محیط زیست","جرایم زیست محیطی","پلمب واحد آلاینده","اخطاریه زیست محیطی","مرجع قضایی محیط زیست","حقوق عامه محیط زیست","ضابط قضایی","درگیری محیط بان","شهادت محیط بان","مصدومیت محیط بان","دستگیری شکارچی","تور صیادی","محمیه"],
    "education_governance": ["سازمان حفاظت محیط زیست","رئیس سازمان حفاظت محیط زیست","شینا انصاری","شورای عالی محیط زیست","صندوق ملی محیط زیست","ارزیابی اثرات زیست محیطی","پیوست زیست محیطی","آمایش سرزمین","اقتصاد سبز","تغییر اقلیم","گرمایش جهانی","گازهای گلخانه ای","ترسیب کربن","بازار کربن","انرژی تجدیدپذیر","تشکل های زیست محیطی","خانه محیط زیست","فرهنگ محیط زیست","آموزش محیط زیست","دیپلماسی محیط زیست","کنوانسیون رامسر","کنوانسیون تنوع زیستی","کنوانسیون تغییر اقلیم","توافق نامه پاریس","اداره کل حفاظت محیط زیست","مدیرکل حفاظت محیط زیست","پایش آنلاین آلودگی","پایش زیست محیطی","هوشمندسازی مناطق","آیین نامه حفاظت"],
}

# لیست سیاه گسترده 130 عبارتی برای حذف اخبار سیاسی، قضایی، درمانی، ورزشی، فرهنگی
BLACKLIST_KEYWORDS: List[str] = [
    "سپاه پاسداران","ترامپ","رژیم صهیونیستی","صهیونیستی","پایگاه آمریکایی","علی السالم","حمله نظامی","تهاجمی علیه ایران","لفاظی","موشک","پهپاد","وزارت خارجه","بقایی","شورای همکاری خلیج","توهمات",
    "سلاح های بیولوژیک","منع سلاح","بیولوژیک","اهل سنت","امور زنان","زنان و خانواده","شیعه و اهل سنت","حجاب","انتخابات","رای گیری","شورای نگهبان","قالیباف",
    "دادستان کل","اژه ای","قوه قضاییه","حساب بانکی","مسدود شدن حساب","زندانی","زندان","پایش زندان","آزادی زندانی","سارق","سرقت","کلاهبرداری","اختلاس",
    "مونوکسیدکربن","مونوکسید کربن","گازگرفتگی","قاتل خاموش","بخاری بدون دودکش","دودکش","مسمومیت با گاز","اورژانس کشور","علوم پزشکی","بیمارستان","هلال احمر","واکسن","کرونا",
    "فوتبال","پرسپولیس","استقلال","لیگ برتر","جام جهانی","کشتی آزاد","کشتی فرنگی","والیبال","بسکتبال","المپیک","المپیاد","مدال طلا","سرمربی","داور مسابقه","نقل و انتقالات",
    "بازیگر","تیاتر","تئاتر","نمایش","سریال تلویزیونی","سینمای ایران","اکران فیلم","کنسرت موسیقی","جشنواره فیلم","روی صحنه","کمدی","آکتور","خواننده",
    "بورس اوراق","شاخص کل بورس","ارز دیجیتال","بیت کوین","قیمت سکه","قیمت طلا","نرخ دلار","تتر","سهام عدالت","یارانه نقدی","کالابرگ","قرعه کشی خودرو","ایران خودرو","سایپا","سهمیه ویژه سوخت","نرخ چهارم بنزین","سوخت گردشگران",
    "قاچاق سوخت","گازوییل قاچاق","کشف گازوییل","سوخت قاچاق","1500 لیتر گازوییل",
    "وزیر پیشنهادی","رای اعتماد","مدیرعامل شرکت ملی صنایع پتروشیمی","راهبری صنعت نفت",
    "ناوگان دریایی","نوسازی ناوگان","سازمان بنادر","دریانورد مفقود","کشتی مروارید","حمل و نقل دریایی",
    "برزیل","میمون های زوزه کش","حشره غول پیکر","اروپا دوباره","نیروگاه های گازسوز اروپا","آلمان",
    "کاپ اخلاق","رتبه چهارم جهان","فال روزانه","طالع بینی","طرز تهیه","آشپزی","رژیم لاغری","جراحی زیبایی","کاشت مو",
    "تصادف","واژگونی خودرو","محور مواصلاتی","ترافیک جاده","موج جدید بارش","سامانه بارشی","کارشناس هواشناسی",
]

# کلمات تک‌قوی که به تنهایی ارزش محیط زیستی دارند
STRONG_SINGLES_RAW = ["مازوت","پسماند","ریزگرد","فرونشست","یوزپلنگ","پلنگ","تالاب","حقابه","خشکسالی","پساب","فاضلاب","انقراض","فرسایش","هورالعظیم","هامون","گاوخونی","ارومیه","انزلی","میانکاله","هیرکانی","زاگرس","شکارچی","محیطبان","زیستگاه","اکوسیستم","فلامینگو","آلودگی"]

# شرط اجباری: متن باید حداقل یکی از این هسته‌های محیط زیستی را داشته باشد
CORE_ENV_TERMS_RAW = ["محیط زیست","حیات وحش","آلودگی","تالاب","جنگل","مرتع","پسماند","پساب","فاضلاب","شکار","صید","یگان","محیط بان","تنوع زیستی","پارک ملی","منطقه حفاظت","حقابه","فرونشست","ریزگرد","گرد و غبار","شاخص هوا","کیفیت هوا","انقراض","گونه","اکوسیستم","منابع طبیعی","آبخوان","دریاچه","خشکیدگی","آتش سوزی","حریق","قاچاق چوب","قطع درخت","هوای پاک","تغییر اقلیم","دریای خزر","خلیج فارس","فرسایش خاک","بیابان","سد","رهاسازی آب","پایش زیست","اخطاریه زیست","پلمب واحد","تنوع زیستی","زیستگاه","کنوانسیون رامسر","آمایش سرزمین","ارزیابی زیست"]

PROVINCE_KEYWORDS: Dict[str, List[str]] = {
    "تهران": ["تهران","شمیرانات","ری","شهرری","اسلامشهر","دماوند","فیروزکوه","ورامین","پردیس","پاکدشت","شهریار","ملارد","رباط کریم","لواسان","جاجرود","سرخه حصار"],
    "اصفهان": ["اصفهان","کاشان","نجف آباد","خمینی شهر","شاهین شهر","فولادشهر","مبارکه","زرین شهر","نطنز","اردستان","نائین","خوانسار","گلپایگان","سمیرم","قمیشلو","کلاه قاضی","زاینده رود","گاوخونی"],
    "خوزستان": ["خوزستان","اهواز","آبادان","خرمشهر","دزفول","اندیمشک","ماهشهر","بندر امام","بهبهان","شوشتر","شوش","ایذه","مسجدسلیمان","شادگان","سوسنگرد","دشت آزادگان","هویزه","امیدیه","کرخه","کارون","هورالعظیم","دزپارت"],
    "مازندران": ["مازندران","ساری","بابل","آمل","قائمشهر","بهشهر","چالوس","نوشهر","رامسر","تنکابن","بابلسر","فریدونکنار","محمودآباد","نور","نکا","گلوگاه","سوادکوه","کلاردشت","میانکاله"],
    "گیلان": ["گیلان","رشت","بندر انزلی","انزلی","لاهیجان","لنگرود","تالش","آستارا","رودسر","صومعه سرا","فومن","ماسال","رودبار","منجیل","سیاهکل","آستانه اشرفیه","بوجاق"],
    "فارس": ["فارس","شیراز","مرودشت","جهرم","فسا","کازرون","لارستان","داراب","فیروزآباد","آباده","اقلید","نی ریز","استهبان","سپیدان","ارژن","پریشان","بختگان","مهارلو"],
    "خراسان رضوی": ["خراسان رضوی","مشهد","نیشابور","سبزوار","تربت حیدریه","کاشمر","قوچان","تربت جام","تایباد","چناران","سرخس","گناباد","تندوره"],
    "آذربایجان شرقی": ["آذربایجان شرقی","تبریز","مراغه","مرند","میانه","اهر","بناب","سراب","آذرشهر","اسکو","شبستر","جلفا","ارس","ارسباران","ورزقان","کلیبر"],
    "آذربایجان غربی": ["آذربایجان غربی","ارومیه","خوی","بوکان","مهاباد","میاندوآب","سلماس","پیرانشهر","نقده","سردشت","ماکو","شاهین دژ","تکاب","اشنویه","مراکان","کانی برازان"],
    "البرز": ["البرز","کرج","ساوجبلاغ","نظرآباد","طالقان","اشتهارد","فردیس","هشتگرد"],
    "مرکزی": ["استان مرکزی","اراک","ساوه","خمین","محلات","دلیجان","شازند","تفرش","آشتیان","تالاب میقان","هفتاد قله"],
    "سیستان و بلوچستان": ["سیستان و بلوچستان","سیستان","بلوچستان","زاهدان","زابل","چابهار","ایرانشهر","سراوان","خاش","کنارک","هامون","هیرمند"],
    "هرمزگان": ["هرمزگان","بندرعباس","قشم","کیش","میناب","بندر لنگه","جاسک","رودان","پارسیان","بستک","هرمز","حرا","گنو"],
    "کرمان": ["کرمان","رفسنجان","سیرجان","جیرفت","بم","زرند","کهنوج","شهربابک","بافت","ماهان","خبر"],
    "گلستان": ["گلستان","گرگان","گنبد کاووس","بندر ترکمن","علی آباد کتول","آق قلا","کردکوی","بندر گز","مینودشت","کلاله","گمیشان","پارک ملی گلستان"],
    "کرمانشاه": ["کرمانشاه","اسلام آباد غرب","جوانرود","کنگاور","سرپل ذهاب","سنقر","هرسین","صحنه","پاوه","قصر شیرین","بیستون"],
    "لرستان": ["لرستان","خرم آباد","بروجرد","دورود","کوهدشت","الیگودرز","نورآباد","پلدختر","ازنا","اشترانکوه"],
    "همدان": ["همدان","ملایر","نهاوند","اسدآباد","تویسرکان","بهار","کبودرآهنگ"],
    "یزد": ["یزد","میبد","اردکان","بافق","مهریز","ابرکوه","طبس","کالمند"],
    "قزوین": ["قزوین","تاکستان","آبیک","بوئین زهرا","آوج","الموت"],
    "بوشهر": ["بوشهر","عسلویه","گناوه","برازجان","دشتستان","کنگان","دیر","جم","خارگ","نای بند","پارس جنوبی","گچساران"],
    "زنجان": ["زنجان","ابهر","خرمدره","قیدار","طارم","ماهنشان","سلطانیه","سهرین"],
    "سمنان": ["سمنان","شاهرود","دامغان","گرمسار","مهدیشهر","توران","خارتوران","قلعه بالا"],
    "کردستان": ["کردستان","سنندج","سقز","مریوان","بانه","قروه","کامیاران","بیجار","زریوار"],
    "اردبیل": ["اردبیل","پارس آباد","مشگین شهر","خلخال","گرمی","بیله سوار","نمین","سرعین","سبلان","نمین","حیران"],
    "چهارمحال و بختیاری": ["چهارمحال و بختیاری","چهارمحال","شهرکرد","بروجن","لردگان","فارسان","کوهرنگ","تنگ صیاد","سبزکوه"],
    "قم": ["قم","جعفریه","کهک","سلفچگان","دریاچه نمک"],
    "ایلام": ["ایلام","دهلران","ایوان","آبدانان","دره شهر","مهران","مانشت"],
    "کهگیلویه و بویراحمد": ["کهگیلویه و بویراحمد","یاسوج","گچساران","دهدشت","دنا","سی سخت","خائیز"],
    "خراسان شمالی": ["خراسان شمالی","بجنورد","شیروان","اسفراین","میاندشت","سالوک"],
    "خراسان جنوبی": ["خراسان جنوبی","بیرجند","قائن","فردوس","نهبندان","سرایان"],
}

STRATEGIC_ASSETS: Dict[str, List[str]] = {
    "دریاچه ارومیه": ["دریاچه ارومیه","ستاد احیای دریاچه ارومیه","تراز دریاچه ارومیه","حقابه دریاچه ارومیه"],
    "تالاب بین‌المللی انزلی": ["تالاب انزلی","مرداب انزلی","سنبل آبی","احیای تالاب انزلی"],
    "تالاب هورالعظیم و خوزستان": ["هورالعظیم","تالاب هورالعظیم","آتش سوزی هورالعظیم","حقابه هورالعظیم"],
    "زاینده‌رود و تالاب گاوخونی": ["زاینده رود","تالاب گاوخونی","گاوخونی","حقابه زاینده رود","بستر خشک زاینده رود","فرونشست اصفهان"],
    "تالاب هامون و سیستان": ["تالاب هامون","هامون","حقابه هیرمند","رودخانه هیرمند","بادهای ۱۲۰ روزه"],
    "جنگل‌های هیرکانی": ["جنگل های هیرکانی","هیرکانی","میراث جهانی هیرکانی","قاچاق چوب شمال"],
    "جنگل‌های بلوط زاگرس": ["جنگل های زاگرس","بلوط زاگرس","خشکیدگی بلوط","آتش سوزی زاگرس"],
    "دریای خزر و میانکاله": ["دریای خزر","تالاب میانکاله","میانکاله","خلیج گرگان","پتروشیمی میانکاله","پسروی آب خزر","فک خزری"],
    "خلیج فارس و تنگه هرمز": ["آلودگی نفتی خلیج فارس","جنگل های حرا","مرجان های خلیج فارس","پارس جنوبی","خلیج فارس"],
    "زیستگاه یوزپلنگ آسیایی": ["یوزپلنگ","یوز ایرانی","توران","ذخیره گاه توران","میاندشت","جاده عباس آباد میامی","تلف شدن یوز"],
}

STANCE_KEYWORDS: Dict[str, List[str]] = {
    "critical_of_doe": ["انتقاد از سازمان محیط زیست","سکوت محیط زیست","بی توجهی محیط زیست","تعلل سازمان","ناکامی محیط زیست","ضعف نظارت","کوتاهی محیط زیست","اعتراض به محیط زیست","مطالبه از رئیس محیط زیست","انفعال محیط زیست","سوءمدیریت زیست محیطی","ترک فعل","گلایه از محیط زیست"],
    "positive_action": ["با دستور رئیس سازمان","اقدام به موقع محیط زیست","پلمب واحد آلاینده","دستگیری شکارچیان","مهار آتش سوزی","رهاسازی در طبیعت","احیای تالاب","تقدیر از محیط بانان","کاهش آلودگی","برخورد قاطع محیط زیست","تخصیص حقابه","موفقیت محیط بانان"],
}

CRISIS_WEIGHTS: List[Tuple[int, List[str]]] = [
    (20, ["شهادت محیط بان","کشته شدن محیط بان","قتل محیط بان","درگیری مسلحانه","جان باختن محیط بان"]),
    (15, ["آتش سوزی گسترده","مرگ دسته جمعی","فاجعه زیست محیطی","بحران ملی","وضعیت فوق العاده","تلف شدن یوزپلنگ","تلف شدن پلنگ"]),
    (10, ["مازوت سوزی","هشدار قرمز","وضعیت قرمز","تعطیلی مدارس","بحران آب","خطر انقراض","شاخص بالای ۲۰۰","بسیار ناسالم","وضعیت خطرناک","فرونشست شدید","ترک فعل"]),
    (7, ["ریزگرد","طوفان گرد و غبار","آتش سوزی","حریق","خشکسالی","شکار غیرمجاز","قاچاق چوب","هوای ناسالم","هشدار نارنجی","پساب صنعتی","قطع درختان"]),
    (4, ["آلودگی","فرونشست","انتقاد","مطالبه","اخطار","پلمب","تخلف زیست محیطی","حقابه"]),
]

_CHAR_TABLE = str.maketrans({"ي":"ی","ى":"ی","ئ":"ی","ك":"ک","ة":"ه","ۀ":"ه","ؤ":"و","إ":"ا","أ":"ا","ٱ":"ا","۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9","٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9"})
_INV_RE = re.compile(r"[\u200b\u200c\u200d\u200e\u200f\ufeff\u202a-\u202e\u00ad\u0640\u064b-\u065f]")
_WS_RE = re.compile(r"\s+")

def strip_html(h: str) -> str:
    if not h: return ""
    s = BeautifulSoup(h, "html.parser")
    for t in s(["script","style"]): t.decompose()
    return s.get_text(separator=" ", strip=True)

def normalize_persian(text: str, for_matching: bool = False) -> str:
    if not text: return ""
    c = strip_html(text).translate(_CHAR_TABLE).replace("\u200c"," ")
    c = _INV_RE.sub("", c)
    c = _WS_RE.sub(" ", c).strip()
    return c.lower() if for_matching else c

NORM_BLACKLIST = [normalize_persian(k, True) for k in BLACKLIST_KEYWORDS]
NORM_CATEGORIES = {cat:[normalize_persian(k, True) for k in kws] for cat,kws in CATEGORY_KEYWORDS.items()}
NORM_PROVINCES = {p:[normalize_persian(k, True) for k in kws] for p,kws in PROVINCE_KEYWORDS.items()}
NORM_ASSETS = {a:[normalize_persian(k, True) for k in kws] for a,kws in STRATEGIC_ASSETS.items()}
NORM_STANCE = {s:[normalize_persian(k, True) for k in kws] for s,kws in STANCE_KEYWORDS.items()}
NORM_CRISIS = [(w,[normalize_persian(k, True) for k in kws]) for w,kws in CRISIS_WEIGHTS]
NORM_STRONG = set(normalize_persian(k, True) for k in STRONG_SINGLES_RAW)
NORM_CORE = [normalize_persian(k, True) for k in CORE_ENV_TERMS_RAW]

def create_http_session() -> requests.Session:
    s = requests.Session()
    retry = Retry(total=HTTP_RETRIES, backoff_factor=1.0, status_forcelist=[429,500,502,503,504], allowed_methods=["GET"])
    a = HTTPAdapter(max_retries=retry)
    s.mount("http://",a); s.mount("https://",a)
    s.headers.update({"User-Agent":USER_AGENT,"Accept":"application/rss+xml, application/xml, */*","Accept-Language":"fa-IR,fa;q=0.9"})
    return s

def extract_timestamp(entry: Any) -> int:
    now_ts = int(time.time())
    for attr in ("published_parsed","updated_parsed"):
        pt = getattr(entry, attr, None) or entry.get(attr)
        if pt:
            try:
                ts = int(calendar.timegm(pt))
                if 1577836800 <= ts <= now_ts+7200: return ts
            except: pass
    for sa in ("published","updated"):
        rd = entry.get(sa)
        if rd and isinstance(rd,str):
            try:
                ts = int(email.utils.parsedate_to_datetime(rd).timestamp())
                if 1577836800 <= ts <= now_ts+7200: return ts
            except: pass
    return now_ts

def to_jalali_str(ts:int)->str:
    dt = datetime.fromtimestamp(ts,tz=pytz.utc).astimezone(TEHRAN_TZ)
    return jdatetime.datetime.fromgregorian(datetime=dt).strftime("%Y/%m/%d %H:%M")

def fetch_single_feed(session, source):
    items=[]; url=source["url"]; ag=source["agency"]; sec=source["section"]
    try:
        r=session.get(url,timeout=HTTP_TIMEOUT); r.raise_for_status()
        entries=getattr(feedparser.parse(r.content),"entries",[]) or []
        for e in entries:
            t=e.get("title",""); sm=e.get("summary","") or e.get("description",""); link=(e.get("link","") or "").strip()
            if not t or not link: continue
            items.append({"raw_title":t,"raw_summary":sm,"link":link,"agency":ag,"section":sec,"timestamp":extract_timestamp(e)})
        logger.info("✓ [%s]: %d خبر خام",ag,len(items))
    except Exception as ex: logger.warning("✗ [%s] خطا: %s",ag,ex)
    return items

def is_blacklisted(nt: str)->bool: return any(b in nt for b in NORM_BLACKLIST)
def has_core_term(nt: str)->bool: return any(c in nt for c in NORM_CORE)

def detect_category_strict(n_title: str, n_full: str):
    best_cat=None; best_score=0
    for cat,kws in NORM_CATEGORIES.items():
        sc=0
        for kw in kws:
            strong = (" " in kw) or (kw in NORM_STRONG)
            if kw in n_title: sc += 5 if strong else 2
            elif kw in n_full: sc += 3 if strong else 1
        if sc>best_score: best_score=sc; best_cat=cat
    if best_score<4: return None, best_score
    if not has_core_term(n_full): return None, best_score
    title_has = any(kw in n_title for kws in NORM_CATEGORIES.values() for kw in kws)
    if not title_has and best_score<6: return None, best_score
    return best_cat, best_score

def detect_province_fixed(n_title: str, n_full: str)->str:
    body = re.sub(r"^[^.]{0,60}[-–—]\s*","",n_full,count=1)
    scores={}
    for prov,kws in NORM_PROVINCES.items():
        s=0
        for kw in kws:
            if kw in n_title: s+=3
            elif kw in body: s+=1
        scores[prov]=s
    best = max(scores.items(), key=lambda x:x[1])
    if best[1]==0: return "ستادی / ملی"
    if best[0]=="تهران" and "تهران" not in n_title and best[1]<=2:
        s2 = sorted(scores.items(), key=lambda x:x[1], reverse=True)
        if len(s2)>1 and s2[1][1]>=2: return s2[1][0]
        return "ستادی / ملی"
    return best[0]

def detect_asset_fixed(n_title: str, n_full: str):
    political = any(w in n_full for w in ["وزارت خارجه","شورای همکاری","سپاه","ترامپ","نظامی","امنیتی","توهمات","بقایی"])
    for asset,kws in NORM_ASSETS.items():
        hit_title = any(kw in n_title for kw in kws)
        hit_full = any(kw in n_full for kw in kws)
        if hit_title or hit_full:
            if political and asset=="خلیج فارس و تنگه هرمز" and not any(w in n_full for w in ["آلودگی نفتی","حرا","مرجان","پارس جنوبی","آلودگی"]):
                continue
            return asset
    return None

def detect_stance(nt: str)->str:
    c=sum(1 for kw in NORM_STANCE["critical_of_doe"] if kw in nt)
    p=sum(1 for kw in NORM_STANCE["positive_action"] if kw in nt)
    if c>0 and c>=p: return "critical_of_doe"
    if p>0: return "positive_action"
    return "neutral_report"

def compute_score(nt: str, stance: str, asset)->int:
    sc=8; seen=set()
    for w,kws in NORM_CRISIS:
        for kw in kws:
            if kw in nt and kw not in seen: sc+=w; seen.add(kw)
    if stance=="critical_of_doe": sc+=14
    if asset: sc+=10
    return max(0,min(100,sc))

def score_to_sev(s:int)->str: return "critical" if s>=60 else ("warning" if s>=30 else "normal")
def aid(link: str, nt: str)->str:
    cl=link.split("?")[0].strip().rstrip("/")
    return hashlib.md5((cl if cl else nt).encode("utf-8")).hexdigest()

FAKE_LINK_PARTS = ["6310001","8560002","1980003","7410004","4120005","9050006"]

def load_existing(fp: str, now_ts:int):
    if not os.path.exists(fp): return []
    try:
        with open(fp,"r",encoding="utf-8") as f: arts=json.load(f).get("news",[])
        out=[]
        for a in arts:
            link=a.get("link","")
            if any(p in link for p in FAKE_LINK_PARTS): continue
            if now_ts-int(a.get("timestamp",0))>5*86400: continue
            out.append(a)
        return out
    except: return []

def build_stats(arts, now_ts):
    cut=now_ts-86400
    l24=sum(1 for a in arts if a.get("timestamp",0)>=cut)
    cc=sum(1 for a in arts if a.get("severity")=="critical"); wc=sum(1 for a in arts if a.get("severity")=="warning"); nc=sum(1 for a in arts if a.get("severity")=="normal")
    ccnt=Counter(a.get("category","education_governance") for a in arts)
    cb={c:ccnt.get(c,0) for c in CATEGORY_META}
    pc=Counter(a.get("province") for a in arts if a.get("province") and a.get("province")!="ستادی / ملی")
    ac=Counter(a["strategic_asset"] for a in arts if a.get("strategic_asset"))
    sc=Counter(a.get("stance","neutral_report") for a in arts)
    agc=Counter(a.get("agency","نامشخص") for a in arts)
    if arts:
        top=max(arts,key=lambda a:(a.get("crisis_score",0),a.get("timestamp",0)))
        tct=top.get("title","وضعیت پایدار"); tcp=top.get("province","ستادی / ملی")
    else: tct="هیچ بحران فعالی ثبت نشده است"; tcp="ستادی / ملی"
    return {"total":len(arts),"last_24h":l24,"critical_count":cc,"warning_count":wc,"normal_count":nc,"category_breakdown":cb,"top_provinces":dict(pc.most_common(10)),"strategic_assets":dict(ac.most_common(10)),"stance_breakdown":{"critical_of_doe":sc.get("critical_of_doe",0),"positive_action":sc.get("positive_action",0),"neutral_report":sc.get("neutral_report",0)},"agency_breakdown":dict(agc.most_common()),"top_crisis_title":tct,"top_crisis_province":tcp}

def run_pipeline()->int:
    t0=time.time(); logger.info("🚀 شروع رصد دقیق 9 فید تخصصی")
    sess=create_http_session(); raw=[]
    for src in RSS_SOURCES: raw.extend(fetch_single_feed(sess,src))
    logger.info("📥 خام: %d",len(raw))
    seen=set(); seen_t=set(); arts=[]
    d_dup=d_bl=d_ir=0
    for it in raw:
        dt=normalize_persian(it["raw_title"],False); ds=normalize_persian(it["raw_summary"],False) or dt
        if len(ds)>SUMMARY_MAX_LEN: ds=ds[:SUMMARY_MAX_LEN].rsplit(" ",1)[0]+"…"
        nt=normalize_persian(dt,True); nf=normalize_persian(f"{dt} {ds}",True)
        _id=aid(it["link"],nt)
        if _id in seen or nt in seen_t: d_dup+=1; continue
        if is_blacklisted(nf): d_bl+=1; continue
        cat,sc = detect_category_strict(nt,nf)
        if cat is None: d_ir+=1; continue
        prov=detect_province_fixed(nt,nf); asset=detect_asset_fixed(nt,nf); st=detect_stance(nf)
        score=compute_score(nf,st,asset); sev=score_to_sev(score)
        seen.add(_id); seen_t.add(nt)
        arts.append({"id":_id,"title":dt,"summary":ds,"link":it["link"],"agency":it["agency"],"section":it["section"],"category":cat,"province":prov,"strategic_asset":asset,"stance":st,"crisis_score":score,"severity":sev,"timestamp":int(it["timestamp"]),"jalali_date":to_jalali_str(it["timestamp"])})
    now_ts=int(time.time())
    for old in load_existing(OUTPUT_FILE,now_ts):
        oid=old.get("id"); ont=normalize_persian(old.get("title",""),True)
        if oid not in seen and ont not in seen_t: seen.add(oid); seen_t.add(ont); arts.append(old)
    arts.sort(key=lambda x:x.get("timestamp",0),reverse=True)
    arts=arts[:MAX_ARTICLES]
    stats=build_stats(arts,now_ts)
    with open(OUTPUT_FILE,"w",encoding="utf-8") as f: json.dump({"schema_version":SCHEMA_VERSION,"last_updated":to_jalali_str(now_ts),"generated_at":now_ts,"statistics":stats,"category_meta":CATEGORY_META,"news":arts},f,ensure_ascii=False,indent=2)
    logger.info("📊 تکراری=%d | سیاه=%d | نامرتبط=%d | نهایی=%d | بحرانی=%d",d_dup,d_bl,d_ir,len(arts),stats["critical_count"])
    logger.info("✅ تمام شد در %.1f ثانیه",time.time()-t0)
    return 0

if __name__=="__main__": sys.exit(run_pipeline())

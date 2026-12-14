#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
سامانه ملی فرماندهی، دیده‌بانی و هوش مصنوعی محیط زیست ایران
موتور رصد خودکار، نرمال‌سازی فارسی، فیلترینگ دو مرحله‌ای و غنی‌سازی هوشمند
نسخه SRS: 1.0 | اسکیما: 7.0 | ویژه دفتر ریاست سازمان حفاظت محیط زیست
"""

from __future__ import annotations

import calendar
import email.utils
import hashlib
import json
import logging
import os
import re
import sys
import time
from collections import Counter
from datetime import datetime
from typing import Any, Dict, List, Optional, Set, Tuple

import feedparser
import jdatetime
import pytz
import requests
from bs4 import BeautifulSoup
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# ==============================================================================
# §1 — تنظیمات، ثابت‌ها و پیکربندی سراسری (Configuration & Constants)
# SRS Ref: NFR-M01..M05, FR-F01..F05, FR-FL01..FL05, FR-E01..E06, §5.1, §5.2
# ==============================================================================

SCHEMA_VERSION: str = "7.0"
OUTPUT_FILE: str = "news_data.json"
MAX_ARTICLES: int = 150
SUMMARY_MAX_LEN: int = 320

HTTP_TIMEOUT: int = 15
HTTP_RETRIES: int = 2
USER_AGENT: str = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/122.0.0.0 Safari/537.36 DOE-Monitor/7.0"
)

TEHRAN_TZ = pytz.timezone("Asia/Tehran")

# پیکربندی لاگ استاندارد
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("DOE-Agent")

# --- ۱.۱ فهرست ۲۳ فید RSS (شامل ۹ فید اختصاصی معرفی‌شده + ۱۴ فید تکمیلی ملی) ---
# SRS Ref: FR-F01, NFR-M01 (افزودن فید جدید تنها با یک خط)
RSS_SOURCES: List[Dict[str, str]] = [
    # ۹ فید اصلی تعیین‌شده در پیوست SRS
    {"agency": "ایرنا", "section": "محیط زیست", "url": "https://www.irna.ir/rss/tp/32"},
    {"agency": "مهر", "section": "محیط زیست", "url": "https://www.mehrnews.com/rss/tp/64"},
    {"agency": "همشهری", "section": "محیط زیست", "url": "https://www.hamshahrionline.ir/rss/tp/584"},
    {"agency": "خبرآنلاین", "section": "محیط زیست", "url": "https://www.khabaronline.ir/rss/tp/44"},
    {"agency": "اطلاعات", "section": "محیط زیست", "url": "https://www.ettelaat.com/rss/tp/65"},
    {"agency": "ایمنا", "section": "محیط زیست", "url": "https://www.imna.ir/rss/tp/153"},
    {"agency": "باشگاه خبرنگاران", "section": "محیط زیست", "url": "https://yjc.ir/fa/rss/5/74"},
    {"agency": "صداوسیما", "section": "محیط زیست", "url": "https://www.iribnews.ir/fa/rss/7/39"},
    {"agency": "راز بقا", "section": "حیات وحش", "url": "https://razebaghaa.ir/fa/rss/7"},
    # ۱۴ فید تکمیلی خبرگزاری‌های رسمی برای پوشش کامل ۲۳ فید (FR-F01)
    {"agency": "ایسنا", "section": "اجتماعی و محیط زیست", "url": "https://www.isna.ir/rss/tp/9"},
    {"agency": "ایسنا", "section": "استان‌ها", "url": "https://www.isna.ir/rss/tp/34"},
    {"agency": "تسنیم", "section": "اجتماعی و محیط زیست", "url": "https://www.tasnimnews.com/fa/rss/feed/0/8/0/%D8%A7%D8%AC%D8%AA%D9%85%D8%A7%D8%B9%DB%8C"},
    {"agency": "تسنیم", "section": "استان‌ها", "url": "https://www.tasnimnews.com/fa/rss/feed/0/7/0/%D8%A7%D8%B3%D8%AA%D8%A7%D9%86-%D9%87%D8%A7"},
    {"agency": "ایرنا", "section": "اجتماعی", "url": "https://www.irna.ir/rss/tp/20"},
    {"agency": "ایرنا", "section": "استان‌ها", "url": "https://www.irna.ir/rss/tp/15"},
    {"agency": "مهر", "section": "اجتماعی", "url": "https://www.mehrnews.com/rss/tp/6"},
    {"agency": "مهر", "section": "استان‌ها", "url": "https://www.mehrnews.com/rss/tp/7"},
    {"agency": "ایلنا", "section": "اجتماعی", "url": "https://www.ilna.ir/fa/rss/6"},
    {"agency": "موج", "section": "اجتماعی", "url": "https://www.mojnews.com/fa/rss/4"},
    {"agency": "برنا", "section": "اجتماعی", "url": "https://www.borna.news/fa/rss/4"},
    {"agency": "همشهری", "section": "شهری و اجتماعی", "url": "https://www.hamshahrionline.ir/rss/tp/6"},
    {"agency": "خبرآنلاین", "section": "جامعه", "url": "https://www.khabaronline.ir/rss/tp/3"},
    {"agency": "ایمنا", "section": "شهر و شهروند", "url": "https://www.imna.ir/rss/tp/11"},
]

# --- ۱.۲ متادیتای ۵ معاونت تخصصی سازمان حفاظت محیط زیست (FR-O04, FR-FL02) ---
CATEGORY_META: Dict[str, Dict[str, str]] = {
    "human_env": {
        "label": "معاونت محیط زیست انسانی",
        "color": "#ef4444",
        "bg": "#fef2f2",
    },
    "natural_env": {
        "label": "معاونت محیط زیست طبیعی و تنوع زیستی",
        "color": "#10b981",
        "bg": "#ecfdf5",
    },
    "marine_env": {
        "label": "معاونت محیط زیست دریایی و تالاب‌ها",
        "color": "#0ea5e9",
        "bg": "#f0f9ff",
    },
    "protection_legal": {
        "label": "یگان حفاظت، حقوقی و امور مجلس",
        "color": "#f59e0b",
        "bg": "#fffbeb",
    },
    "education_governance": {
        "label": "ستاد ریاست، آموزش و مشارکت‌های مردمی",
        "color": "#8b5cf6",
        "bg": "#f5f3ff",
    },
}

# --- ۱.۳ کلیدواژه‌های ۵ معاونت تخصصی (FR-FL02, FR-FL03) ---
CATEGORY_KEYWORDS: Dict[str, List[str]] = {
    "human_env": [
        "آلودگی هوا", "شاخص کیفی هوا", "شاخص هوا", "ذرات معلق", "مازوت", "مازوت سوزی",
        "سوخت مازوت", "وارونگی دما", "اینورژن", "پسماند", "زباله", "دفن پسماند",
        "زباله سوز", "شیرابه", "پساب", "فاضلاب", "آلایندگی", "صنایع آلاینده",
        "معاینه فنی", "خودروهای فرسوده", "بنزین", "گوگرد", "یورو ۴", "یورو 4",
        "ریزگرد", "گرد و غبار", "طوفان گرد و خاک", "کانون گرد و غبار", "هوای ناسالم",
        "هوای پاک", "قانون هوای پاک", "آلودگی صوتی", "آلودگی خاک", "فلزات سنگین",
        "پتروشیمی", "پالایشگاه", "نیروگاه", "کارخانه سیمان", "فولاد", "امحای پسماند",
    ],
    "natural_env": [
        "حیات وحش", "تنوع زیستی", "پارک ملی", "منطقه حفاظت شده", "پناهگاه حیات وحش",
        "اثر طبیعی ملی", "منطقه شکار ممنوع", "پلنگ", "یوزپلنگ", "یوز ایرانی",
        "خرس قهوه ای", "خرس سیاه", "گوزن زرد", "مرال", "شوکا", "قوچ", "میش", "کل و بز",
        "جبیر", "آهو", "گورخر", "پرندگان مهاجر", "فلامینگو", "درنا", "هوبره", "عقاب",
        "جنگل", "مرتع", "جنگل های هیرکانی", "جنگل های زاگرس", "بلوط", "درختکاری",
        "فرسایش خاک", "فرونشست", "فرونشست زمین", "بیابان زایی", "منابع طبیعی",
        "آتش سوزی جنگل", "حریق جنگل", "حریق مراتع", "انقراض", "گونه در خطر",
        "تیمار حیات وحش", "رهاسازی", "سرشماری حیات وحش", "طاعون نشخوارکنندگان", "آنفولانزای فوق حاد",
    ],
    "marine_env": [
        "تالاب", "دریاچه", "حقابه", "دریای خزر", "خلیج فارس", "دریای عمان",
        "دریاچه ارومیه", "تالاب انزلی", "هورالعظیم", "هامون", "گاوخونی", "شادگان",
        "پریشان", "میانکاله", "گمیشان", "بختگان", "مهارلو", "زریوار", "چغاخور",
        "اکوسیستم دریایی", "آلودگی نفتی", "لکه نفتی", "کشند قرمز", "مرجان", "آبگیر",
        "سواحل", "حریم دریا", "فک خزری", "لاک پشت دریایی", "دلفین", "نهنگ",
        "خشکسالی", "تنش آبی", "بحران آب", "سدسازی", "انتقال آب", "شیرین سازی آب",
        "آبخوان", "سفره آب زیرزمینی", "احیای تالاب", "ستاد احیای دریاچه ارومیه",
    ],
    "protection_legal": [
        "یگان حفاظت", "محیط بان", "محیطبان", "پاسگاه محیط بانی", "شکارچی",
        "شکار غیرمجاز", "شکارچیان متخلف", "صید غیرمجاز", "سلاح شکاری", "لاشه",
        "قاچاق حیات وحش", "قاچاق چوب", "قطع درختان", "کوره زغال", "زمین خواری",
        "کوه خواری", "تصرف اراضی", "تخریب محیط زیست", "جرایم زیست محیطی",
        "پلمب واحد آلاینده", "پلمپ", "اخطاریه زیست محیطی", "مرجع قضایی", "دادستان",
        "حقوق عامه", "ضابط قضایی", "درگیری مسلحانه", "شهادت محیط بان", "مصدومیت محیط بان",
    ],
    "education_governance": [
        "سازمان حفاظت محیط زیست", "رئیس سازمان حفاظت محیط زیست", "معاون رئیس جمهور",
        "انصاری", "شینا انصاری", "شورای عالی محیط زیست", "صندوق ملی محیط زیست",
        "ارزیابی اثرات زیست محیطی", "پیوست زیست محیطی", "آمایش سرزمین", "اقتصاد سبز",
        "تغییر اقلیم", "گرمایش جهانی", "گازهای گلخانه ای", "کربن", "انرژی تجدیدپذیر",
        "سمن", "تشکل های زیست محیطی", "خانه محیط زیست", "فرهنگ محیط زیست",
        "آموزش محیط زیست", "دیپلماسی محیط زیست", "کنوانسیون", "کاپ", "بودجه محیط زیست",
        "اداره کل حفاظت محیط زیست", "مدیرکل حفاظت محیط زیست", "پایش آنلاین",
    ],
}

# --- ۱.۴ لیست سیاه (Blacklist) حداقل ۴۵ عبارت نامرتبط برای حذف فوری (FR-FL01) ---
BLACKLIST_KEYWORDS: List[str] = [
    "فوتبال", "لیگ برتر", "جام جهانی", "پرسپولیس", "استقلال", "تیم ملی فوتبال",
    "کشتی آزاد", "کشتی فرنگی", "والیبال", "بسکتبال", "المپیک", "داور مسابقه",
    "سرمربی", "نقل و انتقالات", "گلزنی", "پنالتی", "پخش زنده بازی",
    "بورس اوراق بهادار", "شاخص کل بورس", "ارز دیجیتال", "بیت کوین", "اتریوم",
    "رمزارز", "تتر", "قیمت سکه", "قیمت طلا", "حراج سکه", "نرخ دلار",
    "جشنواره فیلم فجر", "سریال تلویزیونی", "سینمای ایران", "اکران فیلم", "کنسرت موسیقی",
    "فال روزانه", "طالع بینی", "جدول روزنامه", "تست شخصیت", "طرز تهیه", "آشپزی",
    "رژیم لاغری", "جراحی زیبایی", "کاشت مو", "قرعه کشی خودرو", "پیش فروش ایران خودرو",
    "پیش فروش سایپا", "یارانه نقدی", "کالابرگ الکترونیکی", "سهام عدالت",
]

# --- ۱.۵ نقشه ۳۱ استان کشور به همراه کلان‌شهرها و شهرستان‌های کلیدی (FR-E01) ---
PROVINCE_KEYWORDS: Dict[str, List[str]] = {
    "تهران": ["تهران", "شمیرانات", "ری", "شهرری", "اسلامشهر", "دماوند", "فیروزکوه", "ورامین", "پردیس", "پاکدشت", "شهریار", "ملارد", "رباط کریم", "لواسان", "جاجرود", "سرخه حصار", "لار"],
    "اصفهان": ["اصفهان", "کاشان", "نجف آباد", "خمینی شهر", "شاهین شهر", "فولادشهر", "مبارکه", "زرین شهر", "لنجان", "نطنز", "اردستان", "نائین", "خوانسار", "گلپایگان", "سمیرم", "فریدونشهر", "قمیشلو", "کلاه قاضی"],
    "خوزستان": ["خوزستان", "اهواز", "آبادان", "خرمشهر", "دزفول", "اندیمشک", "ماهشهر", "بندر امام", "بهبهان", "شوشتر", "شوش", "ایذه", "مسجدسلیمان", "شادگان", "سوسنگرد", "دشت آزادگان", "هویزه", "امیدیه", "رامهرمز", "باغملک", "هندیجان", "کرخه", "کارون"],
    "مازندران": ["مازندران", "ساری", "بابل", "آمل", "قائمشهر", "بهشهر", "چالوس", "نوشهر", "رامسر", "تنکابن", "بابلسر", "فریدونکنار", "محمودآباد", "نور", "نکا", "گلوگاه", "سوادکوه", "کلاردشت", "عباس آباد", "جویبار"],
    "گیلان": ["گیلان", "رشت", "بندر انزلی", "انزلی", "لاهیجان", "لنگرود", "تالش", "آستارا", "رودسر", "صومعه سرا", "فومن", "ماسال", "رودبار", "منجیل", "سیاهکل", "آستانه اشرفیه", "رضوانشهر", "بوجاق"],
    "فارس": ["فارس", "شیراز", "مرودشت", "جهرم", "فسا", "کازرون", "لارستان", "داراب", "فیروزآباد", "آباده", "اقلید", "نی ریز", "استهبان", "سپیدان", "پاسارگاد", "بموی", "ارژن", "پریشان", "بختگان", "مهارلو"],
    "خراسان رضوی": ["خراسان رضوی", "مشهد", "نیشابور", "سبزوار", "تربت حیدریه", "کاشمر", "قوچان", "تربت جام", "تایباد", "چناران", "سرخس", "گناباد", "فریمان", "درگز", "کلات", "خواف", "تندوره"],
    "آذربایجان شرقی": ["آذربایجان شرقی", "تبریز", "مراغه", "مرند", "میانه", "اهر", "بناب", "سراب", "آذرشهر", "اسکو", "شبستر", "جلفا", "ارس", "ارسباران", "ورزقان", "کلیبر", "هشترود", "سهند"],
    "آذربایجان غربی": ["آذربایجان غربی", "ارومیه", "خوی", "بوکان", "مهاباد", "میاندوآب", "سلماس", "پیرانشهر", "نقده", "سردشت", "ماکو", "شاهین دژ", "تکاب", "اشنویه", "چالدران", "کانی برازان"],
    "البرز": ["البرز", "کرج", "ساوجبلاغ", "نظرآباد", "طالقان", "اشتهارد", "فردیس", "هشتگرد", "چالوس کرج"],
    "مرکزی": ["استان مرکزی", "اراک", "ساوه", "خمین", "محلات", "دلیجان", "شازند", "تفرش", "آشتیان", "زرندیه", "کمیجان", "تالاب میقان", "هفتاد قله"],
    "سیستان و بلوچستان": ["سیستان و بلوچستان", "سیستان", "بلوچستان", "زاهدان", "زابل", "چابهار", "ایرانشهر", "سراوان", "خاش", "کنارک", "نیکشهر", "زهک", "هیرمند", "سرباز", "گاندو"],
    "هرمزگان": ["هرمزگان", "بندرعباس", "قشم", "کیش", "میناب", "بندر لنگه", "جاسک", "رودان", "حاجی آباد", "پارسیان", "بستک", "خمیر", "ابوموسی", "هرمز", "هنگام", "حرا", "گنو"],
    "کرمان": ["کرمان", "رفسنجان", "سیرجان", "جیرفت", "بم", "زرند", "کهنوج", "شهربابک", "بافت", "بردسیر", "راور", "عنبرآباد", "منوجان", "خبر"],
    "گلستان": ["گلستان", "گرگان", "گنبد کاووس", "گنبدکاووس", "بندر ترکمن", "علی آباد کتول", "آق قلا", "کردکوی", "بندر گز", "مینودشت", "کلاله", "آزادشهر", "گمیشان", "مراوه تپه", "پارک ملی گلستان"],
    "کرمانشاه": ["کرمانشاه", "اسلام آباد غرب", "جوانرود", "کنگاور", "سرپل ذهاب", "سنقر", "هرسین", "صحنه", "پاوه", "قصر شیرین", "گیلانغرب", "روانسر", "بیستون"],
    "لرستان": ["لرستان", "خرم آباد", "بروجرد", "دورود", "کوهدشت", "الیگودرز", "نورآباد", "پلدختر", "ازنا", "الشتر", "سلسله", "دلفان", "اشترانکوه"],
    "همدان": ["همدان", "ملایر", "نهاوند", "اسدآباد", "تویسرکان", "بهار", "کبودرآهنگ", "رزن", "فامنین"],
    "یزد": ["یزد", "میبد", "اردکان", "بافق", "مهریز", "ابرکوه", "طبس", "تفت", "خاتم", "بهاباد", "کالمند"],
    "قزوین": ["قزوین", "تاکستان", "آبیک", "بوئین زهرا", "البرز قزوین", "آوج", "الموت"],
    "بوشهر": ["بوشهر", "عسلویه", "بندر گناوه", "گناوه", "برازجان", "دشتستان", "کنگان", "دیر", "جم", "تنگستان", "دیلم", "خارگ", "نای بند", "پارس جنوبی"],
    "زنجان": ["زنجان", "ابهر", "خرمدره", "قیدار", "خدابنده", "طارم", "ماهنشان", "سلطانیه", "سهرین"],
    "سمنان": ["سمنان", "شاهرود", "دامغان", "گرمسار", "مهدیشهر", "آرادان", "میامی", "سرخه", "توران", "خارتوران", "خوش ییلاق"],
    "کردستان": ["کردستان", "سنندج", "سقز", "مریوان", "بانه", "قروه", "کامیاران", "بیجار", "دیواندره", "دهگلان", "سروآباد", "زریوار", "شاهو"],
    "اردبیل": ["اردبیل", "پارس آباد", "مشگین شهر", "خلخال", "گرمی", "بیله سوار", "نمین", "نیر", "سرعین", "کوثر", "سبلان", "مغان"],
    "چهارمحال و بختیاری": ["چهارمحال و بختیاری", "چهارمحال", "شهرکرد", "بروجن", "لردگان", "فارسان", "کوهرنگ", "اردل", "بن", "سامان", "کیار", "تنگ صیاد", "سبزکوه"],
    "قم": ["قم", "جعفریه", "کهک", "سلفچگان", "دستجرد", "دریاچه نمک قم"],
    "ایلام": ["ایلام", "دهلران", "ایوان", "آبدانان", "دره شهر", "مهران", "سرابله", "چرداول", "ملکشاهی", "مانشت"],
    "کهگیلویه و بویراحمد": ["کهگیلویه و بویراحمد", "کهگیلویه", "یاسوج", "گچساران", "دهدشت", "بویراحمد", "دنا", "باشت", "چرام", "لنده", "سی سخت", "خائیز"],
    "خراسان شمالی": ["خراسان شمالی", "بجنورد", "شیروان", "اسفراین", "آشخانه", "مانه و سملقان", "جاجرم", "گرمه", "فاروج", "میاندشت", "سالوک", "ساریگل"],
    "خراسان جنوبی": ["خراسان جنوبی", "بیرجند", "قائن", "قاینات", "طبس", "فردوس", "نهبندان", "سرایان", "سربیشه", "بشرویه", "درمیان", "زیرکوه"],
}

# --- ۱.۶ ده کانون استراتژیک ملی (FR-E02, NFR-M03: حداقل ۵ کلیدواژه برای هر کانون) ---
STRATEGIC_ASSETS: Dict[str, List[str]] = {
    "دریاچه ارومیه": [
        "دریاچه ارومیه", "نگین فیروزه ای", "ستاد احیای دریاچه ارومیه",
        "تراز دریاچه ارومیه", "حقابه دریاچه ارومیه", "خشک شدن ارومیه", "پمپاژ آب به ارومیه",
    ],
    "تالاب بین‌المللی انزلی": [
        "تالاب انزلی", "مرداب انزلی", "سنبل آبی", "احیای تالاب انزلی",
        "رسوب گذاری انزلی", "پسروی آب انزلی", "اکوسیستم تالاب انزلی",
    ],
    "تالاب هورالعظیم و خوزستان": [
        "هورالعظیم", "تالاب هورالعظیم", "مخازن هورالعظیم", "آتش سوزی هورالعظیم",
        "حقابه هورالعظیم", "بخش عراقی هورالعظیم", "ریزگرد خوزستان",
    ],
    "زاینده‌رود و تالاب گاوخونی": [
        "زاینده رود", "تالاب گاوخونی", "گاوخونی", "حقابه زاینده رود",
        "بستر خشک زاینده رود", "سد زاینده رود", "فرونشست اصفهان",
    ],
    "تالاب هامون و سیستان": [
        "تالاب هامون", "هامون", "حقابه هیرمند", "رودخانه هیرمند",
        "طوفان سیستان", "بادهای ۱۲۰ روزه", "چاه نیمه", "گرد و خاک سیستان",
    ],
    "جنگل‌های هیرکانی": [
        "جنگل های هیرکانی", "هیرکانی", "میراث جهانی هیرکانی", "قاچاق چوب شمال",
        "جنگل خواری شمال", "الیمستان", "ابرجنگل هیرکانی",
    ],
    "جنگل‌های بلوط زاگرس": [
        "جنگل های زاگرس", "بلوط زاگرس", "خشکیدگی بلوط", "آتش سوزی زاگرس",
        "زغال گیری زاگرس", "آفت جوانه خوار بلوط", "رویشگاه زاگرس",
    ],
    "دریای خزر و میانکاله": [
        "دریای خزر", "تالاب میانکاله", "میانکاله", "خلیج گرگان",
        "پتروشیمی میانکاله", "پسروی آب خزر", "کاهش تراز خزر", "فک خزری",
    ],
    "خلیج فارس و تنگه هرمز": [
        "خلیج فارس", "تنگه هرمز", "آلودگی نفتی خلیج فارس", "جنگل های حرا",
        "مرجان های خلیج فارس", "پارس جنوبی", "عسلویه", "دریای عمان",
    ],
    "زیستگاه یوزپلنگ آسیایی": [
        "یوزپلنگ", "یوز ایرانی", "یوزپلنگ آسیایی", "توران", "ذخیره گاه توران",
        "میاندشت", "جاده عباس آباد میامی", "تلف شدن یوز", "کوشکی", "دلبر",
    ],
}

# --- ۱.۷ کلیدواژه‌های سنجش جهت رسانه (FR-E03) ---
STANCE_KEYWORDS: Dict[str, List[str]] = {
    "critical_of_doe": [
        "انتقاد از سازمان محیط زیست", "سکوت محیط زیست", "بی توجهی محیط زیست",
        "تعلل سازمان حفاظت محیط زیست", "ناکامی محیط زیست", "ضعف نظارت",
        "کوتاهی محیط زیست", "اعتراض به محیط زیست", "مطالبه از رئیس محیط زیست",
        "چرا محیط زیست", "انفعال محیط زیست", "سوءمدیریت زیست محیطی",
        "ترک فعل", "عدم برخورد", "نارضایتی مردم از آلودگی", "گلایه از محیط زیست",
    ],
    "positive_action": [
        "با دستور رئیس سازمان", "اقدام به موقع محیط زیست", "پلمب واحد آلاینده",
        "دستگیری شکارچیان", "مهار آتش سوزی", "رهاسازی در طبیعت", "احیای تالاب",
        "تقدیر از محیط بانان", "کاهش آلودگی", "برخورد قاطع محیط زیست",
        "افتتاح پروژه زیست محیطی", "تجهیز یگان حفاظت", "تخصیص حقابه",
        "توقف پروژه آلاینده", "موفقیت محیط بانان", "ثبت تصویر پلنگ", "ثبت تصویر یوز",
    ],
}

# --- ۱.۸ جدول وزن‌دهی ۵ سطحی امتیاز تهدید (FR-E04, §5.2) ---
CRISIS_WEIGHTS: List[Tuple[int, List[str]]] = [
    # سطح ۱ — بحران جانی (وزن ۲۰)
    (20, [
        "شهادت محیط بان", "کشته شدن محیط بان", "قتل محیط بان", "درگیری مسلحانه",
        "شلیک شکارچی", "جان باختن محیط بان", "تلفات جانی", "مسمومیت شدید",
    ]),
    # سطح ۲ — فاجعه ملی (وزن ۱۵)
    (15, [
        "آتش سوزی گسترده", "مرگ دسته جمعی", "تلف شدن صدها", "تلف شدن هزاران",
        "فاجعه زیست محیطی", "بحران ملی", "وضعیت فوق العاده", "نشت نفتی گسترده",
        "تلف شدن یوزپلنگ", "تلف شدن پلنگ", "خشک شدن کامل",
    ]),
    # سطح ۳ — بحران جدی (وزن ۱۰)
    (10, [
        "مازوت سوزی", "هشدار قرمز", "وضعیت قرمز", "تعطیلی مدارس", "تعطیلی ادارات",
        "بحران آب", "خطر انقراض", "شاخص بالای ۲۰۰", "شاخص بالای 200", "بسیار ناسالم",
        "خطرناک", "فرونشست شدید", "ترک فعل", "تصرف غیرقانونی", "شیوع طاعون",
    ]),
    # سطح ۴ — هشدار متوسط (وزن ۷)
    (7, [
        "ریزگرد", "طوفان گرد و غبار", "آتش سوزی", "حریق", "خشکسالی", "شکار غیرمجاز",
        "قاچاق چوب", "قاچاق حیات وحش", "هوای ناسالم", "هشدار نارنجی", "پسماند پزشکی",
        "پساب صنعتی", "تخلیه فاضلاب", "قطع درختان", "مصدومیت محیط بان",
    ]),
    # سطح ۵ — رصد عادی (وزن ۴)
    (4, [
        "آلودگی", "فرونشست", "سیل", "انتقاد", "مطالبه", "اخطار", "پلمب",
        "تخلف زیست محیطی", "زباله", "کم آبی", "حقابه", "گرد و خاک",
    ]),
]


# ==============================================================================
# §2 — ماژول پاکسازی HTML و پردازش زبان طبیعی فارسی (FR-NLP)
# SRS Ref: FR-N01..FR-N05
# ==============================================================================

# جدول تبدیل حروف عربی به فارسی استاندارد و ارقام به لاتین (FR-N01, FR-N03)
_CHAR_TRANSLATION_TABLE = str.maketrans({
    "ي": "ی",
    "ى": "ی",
    "ئ": "ی",
    "ك": "ک",
    "ة": "ه",
    "ۀ": "ه",
    "ؤ": "و",
    "إ": "ا",
    "أ": "ا",
    "ٱ": "ا",
    # اعداد فارسی به لاتین
    "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
    "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
    # اعداد عربی به لاتین
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
    "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
})

# الگوی حذف کاراکترهای نامرئی: ZWNJ, ZWJ, BOM, U+200B..U+200F, U+202A..U+202E, کشیده (FR-N02)
_INVISIBLE_CHARS_RE = re.compile(
    r"[\u200b\u200c\u200d\u200e\u200f\ufeff\u202a-\u202e\u00ad\u0640\u064b-\u065f]"
)
_WHITESPACE_RE = re.compile(r"\s+")


def strip_html(raw_html: str) -> str:
    """پاکسازی کامل تگ‌های HTML با BeautifulSoup قبل از عملیات NLP (FR-N05)."""
    if not raw_html:
        return ""
    soup = BeautifulSoup(raw_html, "html.parser")
    for tag in soup(["script", "style"]):
        tag.decompose()
    return soup.get_text(separator=" ", strip=True)


def normalize_persian(text: str, for_matching: bool = False) -> str:
    """
    نرمال‌سازی متن فارسی طبق FR-N01 تا FR-N04:
    - تبدیل حروف عربی به فارسی استاندارد (ي→ی، ك→ک، ة→ه، ؤ→و، إ/أ/ٱ→ا، ئ→ی)
    - تبدیل اعداد فارسی/عربی به لاتین (۰-۹ → 0-9)
    - حذف کاراکترهای نامرئی (ZWNJ, ZWJ, BOM) و یکسان‌سازی فاصله‌ها
    """
    if not text:
        return ""
    cleaned = strip_html(text)
    cleaned = cleaned.translate(_CHAR_TRANSLATION_TABLE)
    # جایگزینی نیم‌فاصله با فاصله و حذف سایر کاراکترهای کنترلی نامرئی
    cleaned = cleaned.replace("\u200c", " ")
    cleaned = _INVISIBLE_CHARS_RE.sub("", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    if for_matching:
        cleaned = cleaned.lower()
    return cleaned


# پیش‌نرمال‌سازی تمام دیکشنری‌های کلیدواژه برای تضمین تطابق ۱۰۰٪ (FR-N04)
NORM_BLACKLIST: List[str] = [normalize_persian(kw, True) for kw in BLACKLIST_KEYWORDS]
NORM_CATEGORIES: Dict[str, List[str]] = {
    cat: [normalize_persian(kw, True) for kw in kws]
    for cat, kws in CATEGORY_KEYWORDS.items()
}
NORM_PROVINCES: Dict[str, List[str]] = {
    prov: [normalize_persian(kw, True) for kw in kws]
    for prov, kws in PROVINCE_KEYWORDS.items()
}
NORM_ASSETS: Dict[str, List[str]] = {
    asset: [normalize_persian(kw, True) for kw in kws]
    for asset, kws in STRATEGIC_ASSETS.items()
}
NORM_STANCE: Dict[str, List[str]] = {
    stance: [normalize_persian(kw, True) for kw in kws]
    for stance, kws in STANCE_KEYWORDS.items()
}
NORM_CRISIS_WEIGHTS: List[Tuple[int, List[str]]] = [
    (weight, [normalize_persian(kw, True) for kw in kws])
    for weight, kws in CRISIS_WEIGHTS
]


# ==============================================================================
# §3 — ماژول دریافت و پارس فیدهای خبری (FR-FETCH)
# SRS Ref: FR-F01..FR-F05, FR-E06
# ==============================================================================

def create_http_session() -> requests.Session:
    """ایجاد نشست HTTP با User-Agent مرورگر و استراتژی Retry=2 (FR-F03)."""
    session = requests.Session()
    retry_strategy = Retry(
        total=HTTP_RETRIES,
        read=HTTP_RETRIES,
        connect=HTTP_RETRIES,
        backoff_factor=1.0,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET"],
    )
    adapter = HTTPAdapter(max_retries=retry_strategy)
    session.mount("http://", adapter)
    session.mount("https://", adapter)
    session.headers.update({
        "User-Agent": USER_AGENT,
        "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
        "Accept-Language": "fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7",
    })
    return session


def extract_timestamp(entry: Any) -> int:
    """استخراج Unix Timestamp از published_parsed، updated_parsed، dc:date یا fallback به now (FR-F05)."""
    now_ts = int(time.time())
    for attr in ("published_parsed", "updated_parsed", "created_parsed"):
        parsed_tuple = getattr(entry, attr, None) or entry.get(attr)
        if parsed_tuple:
            try:
                ts = int(calendar.timegm(parsed_tuple))
                if 1577836800 <= ts <= now_ts + 7200:
                    return ts
            except Exception:
                pass

    for str_attr in ("published", "updated", "dc_date", "date"):
        raw_date = entry.get(str_attr)
        if raw_date and isinstance(raw_date, str):
            try:
                dt = email.utils.parsedate_to_datetime(raw_date)
                ts = int(dt.timestamp())
                if 1577836800 <= ts <= now_ts + 7200:
                    return ts
            except Exception:
                pass
    return now_ts


def to_jalali_str(unix_ts: int) -> str:
    """تبدیل Unix Timestamp به تاریخ شمسی با تایم‌زون تهران (FR-E06)."""
    dt_utc = datetime.fromtimestamp(unix_ts, tz=pytz.utc)
    dt_tehran = dt_utc.astimezone(TEHRAN_TZ)
    j_dt = jdatetime.datetime.fromgregorian(datetime=dt_tehran)
    return j_dt.strftime("%Y/%m/%d %H:%M")


def fetch_single_feed(session: requests.Session, source: Dict[str, str]) -> List[Dict[str, Any]]:
    """دریافت و پارس مستقل یک فید RSS/Atom در بلوک ایمن (FR-F02, FR-F04)."""
    url = source["url"]
    agency = source["agency"]
    section = source["section"]
    raw_items: List[Dict[str, Any]] = []

    try:
        response = session.get(url, timeout=HTTP_TIMEOUT)
        response.raise_for_status()
        parsed = feedparser.parse(response.content)
        entries = getattr(parsed, "entries", []) or []

        for entry in entries:
            raw_title = entry.get("title", "")
            raw_summary = entry.get("summary", "") or entry.get("description", "")
            link = (entry.get("link", "") or "").strip()
            if not raw_title or not link:
                continue

            ts = extract_timestamp(entry)
            raw_items.append({
                "raw_title": raw_title,
                "raw_summary": raw_summary,
                "link": link,
                "agency": agency,
                "section": section,
                "timestamp": ts,
            })

        logger.info("✓ [%s - %s]: %d خبر خام دریافت شد.", agency, section, len(raw_items))
    except Exception as exc:
        logger.warning("✗ خطا در دریافت فید [%s - %s] (%s): %s", agency, section, url, exc)

    return raw_items


# ==============================================================================
# §4 — ماژول فیلترینگ، دسته‌بندی و غنی‌سازی هوشمند (FR-FILTER & FR-ENRICH)
# SRS Ref: FR-FL01..FR-FL05, FR-E01..FR-E05
# ==============================================================================

def is_blacklisted(norm_text: str) -> bool:
    """مرحله اول فیلتر: بررسی لیست سیاه (FR-FL01)."""
    return any(b_kw in norm_text for b_kw in NORM_BLACKLIST)


def detect_category(norm_text: str, section: str) -> Optional[str]:
    """
    مرحله دوم فیلتر و دسته‌بندی در ۵ معاونت تخصصی با امتیازدهی کلیدواژه (FR-FL02, FR-FL03).
    اگر هیچ کلیدواژه‌ای تطابق نداشت، None برمی‌گرداند تا خبر حذف شود.
    """
    scores: Dict[str, int] = {cat: 0 for cat in CATEGORY_META}
    for cat, kws in NORM_CATEGORIES.items():
        for kw in kws:
            if kw in norm_text:
                # کلیدواژه‌های چندکلمه‌ای وزن دقیق‌تری دارند
                scores[cat] += 2 if " " in kw else 1

    best_cat, best_score = max(scores.items(), key=lambda item: item[1])
    if best_score > 0:
        return best_cat

    # برای فیدهای تخصصی که خودشان صرفاً محیط زیست یا حیات وحش هستند، بررسی حداقل ارتباط زیست‌محیطی
    if section == "حیات وحش" and any(w in norm_text for w in ["حیوان", "گونه", "طبیعت", "زیستگاه", "پرنده", "مار", "گربه"]):
        return "natural_env"

    return None


def detect_province(norm_text: str) -> str:
    """تشخیص استان از روی نام استان یا شهرهای آن؛ پیش‌فرض: ستادی / ملی (FR-E01)."""
    best_province = "ستادی / ملی"
    best_hits = 0

    for province, kws in NORM_PROVINCES.items():
        hits = sum(1 for kw in kws if kw in norm_text)
        if hits > best_hits:
            best_hits = hits
            best_province = province

    return best_province


def detect_strategic_asset(norm_text: str) -> Optional[str]:
    """تشخیص ۱۰ کانون استراتژیک ملی (FR-E02)."""
    for asset_name, kws in NORM_ASSETS.items():
        if any(kw in norm_text for kw in kws):
            return asset_name
    return None


def detect_stance(norm_text: str) -> str:
    """سنجش جهت‌گیری رسانه نسبت به عملکرد سازمان (FR-E03)."""
    crit_hits = sum(1 for kw in NORM_STANCE["critical_of_doe"] if kw in norm_text)
    pos_hits = sum(1 for kw in NORM_STANCE["positive_action"] if kw in norm_text)

    if crit_hits > 0 and crit_hits >= pos_hits:
        return "critical_of_doe"
    if pos_hits > 0:
        return "positive_action"
    return "neutral_report"


def compute_crisis_score(norm_text: str, stance: str, strategic_asset: Optional[str]) -> int:
    """محاسبه امتیاز تهدید در بازه [0, 100] بر اساس جدول وزن‌دهی ۵ سطحی (FR-E04, §5.2)."""
    score = 12  # امتیاز پایه هر خبر محیط زیستی تاییدشده
    matched_terms: Set[str] = set()

    for weight, kws in NORM_CRISIS_WEIGHTS:
        for kw in kws:
            if kw in norm_text and kw not in matched_terms:
                score += weight
                matched_terms.add(kw)

    if stance == "critical_of_doe":
        score += 14
    if strategic_asset is not None:
        score += 10

    return max(0, min(100, score))


def score_to_severity(score: int) -> str:
    """تبدیل امتیاز تهدید به سطح بحران طبق آستانه‌های SRS (FR-E05, §5.2)."""
    if score >= 60:
        return "critical"
    if score >= 30:
        return "warning"
    return "normal"


def compute_article_id(link: str, norm_title: str) -> str:
    """تولید شناسه یکتا MD5 بر اساس URL یا عنوان نرمال‌شده (FR-FL04)."""
    clean_link = link.split("?")[0].strip().rstrip("/")
    seed = clean_link if clean_link else norm_title
    return hashlib.md5(seed.encode("utf-8")).hexdigest()


# ==============================================================================
# §5 — ماژول ساخت آمار، متادیتا و ذخیره‌سازی (FR-OUTPUT)
# SRS Ref: FR-O01..FR-O06, NFR-R03, §5.1
# ==============================================================================

def load_existing_articles(filepath: str) -> List[Dict[str, Any]]:
    """بازیابی اخبار قبلی برای حفظ پایداری داده در صورت قطعی موقت فیدها (NFR-R03)."""
    if not os.path.exists(filepath):
        return []
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            data = json.load(f)
        articles = data.get("news", [])
        if isinstance(articles, list):
            return articles
    except Exception as exc:
        logger.warning("امکان خواندن فایل قبلی %s وجود نداشت: %s", filepath, exc)
    return []


def build_statistics(articles: List[Dict[str, Any]], now_ts: int) -> Dict[str, Any]:
    """محاسبه دقیق تمام شاخص‌های آماری و مدیریتی (FR-O02, FR-O03, §5.1)."""
    cutoff_24h = now_ts - 86400

    last_24h = sum(1 for a in articles if a.get("timestamp", 0) >= cutoff_24h)
    critical_count = sum(1 for a in articles if a.get("severity") == "critical")
    warning_count = sum(1 for a in articles if a.get("severity") == "warning")
    normal_count = sum(1 for a in articles if a.get("severity") == "normal")

    cat_counter: Counter = Counter(a.get("category", "education_governance") for a in articles)
    category_breakdown = {cat: cat_counter.get(cat, 0) for cat in CATEGORY_META}

    prov_counter: Counter = Counter(
        a.get("province", "ستادی / ملی")
        for a in articles
        if a.get("province") and a.get("province") != "ستادی / ملی"
    )
    top_provinces = dict(prov_counter.most_common(10))

    asset_counter: Counter = Counter(
        a["strategic_asset"]
        for a in articles
        if a.get("strategic_asset")
    )
    strategic_assets = dict(asset_counter.most_common(10))

    stance_counter: Counter = Counter(a.get("stance", "neutral_report") for a in articles)
    stance_breakdown = {
        "critical_of_doe": stance_counter.get("critical_of_doe", 0),
        "positive_action": stance_counter.get("positive_action", 0),
        "neutral_report": stance_counter.get("neutral_report", 0),
    }

    agency_counter: Counter = Counter(a.get("agency", "نامشخص") for a in articles)
    agency_breakdown = dict(agency_counter.most_common())

    # شناسایی بحرانی‌ترین خبر روز برای نمایش در KPI هدر
    if articles:
        top_crisis = max(articles, key=lambda a: (a.get("crisis_score", 0), a.get("timestamp", 0)))
        top_crisis_title = top_crisis.get("title", "وضعیت پایدار")
        top_crisis_province = top_crisis.get("province", "ستادی / ملی")
    else:
        top_crisis_title = "هیچ بحران فعالی ثبت نشده است"
        top_crisis_province = "ستادی / ملی"

    return {
        "total": len(articles),
        "last_24h": last_24h,
        "critical_count": critical_count,
        "warning_count": warning_count,
        "normal_count": normal_count,
        "category_breakdown": category_breakdown,
        "top_provinces": top_provinces,
        "strategic_assets": strategic_assets,
        "stance_breakdown": stance_breakdown,
        "agency_breakdown": agency_breakdown,
        "top_crisis_title": top_crisis_title,
        "top_crisis_province": top_crisis_province,
    }


def run_pipeline() -> int:
    """اجرای کامل خط لوله رصد، پالایش، غنی‌سازی و تولید news_data.json."""
    start_time = time.time()
    logger.info("🚀 آغاز اجرای پایپ‌لاین رصد ملی محیط زیست ایران (نسخه اسکیما %s)", SCHEMA_VERSION)

    session = create_http_session()
    raw_entries: List[Dict[str, Any]] = []

    for source in RSS_SOURCES:
        items = fetch_single_feed(session, source)
        raw_entries.extend(items)

    logger.info("📥 مجموع اخبار خام دریافتی از %d فید: %d مورد", len(RSS_SOURCES), len(raw_entries))

    seen_ids: Set[str] = set()
    seen_titles: Set[str] = set()
    enriched_articles: List[Dict[str, Any]] = []

    discarded_blacklist = 0
    discarded_irrelevant = 0
    discarded_duplicate = 0

    for item in raw_entries:
        display_title = normalize_persian(item["raw_title"], for_matching=False)
        display_summary = normalize_persian(item["raw_summary"], for_matching=False)
        if not display_summary:
            display_summary = display_title
        if len(display_summary) > SUMMARY_MAX_LEN:
            display_summary = display_summary[:SUMMARY_MAX_LEN].rsplit(" ", 1)[0] + "…"

        norm_title = normalize_persian(display_title, for_matching=True)
        norm_full = normalize_persian(f"{display_title} {display_summary}", for_matching=True)

        # ۱. رفع تکراری‌ها بر اساس MD5 لینک و عنوان نرمال‌شده (FR-FL04)
        article_id = compute_article_id(item["link"], norm_title)
        if article_id in seen_ids or norm_title in seen_titles:
            discarded_duplicate += 1
            continue

        # ۲. فیلتر مرحله اول: لیست سیاه (FR-FL01)
        if is_blacklisted(norm_full):
            discarded_blacklist += 1
            continue

        # ۳. فیلتر مرحله دوم: تطابق با ۵ معاونت تخصصی (FR-FL02, FR-FL03)
        category = detect_category(norm_full, item["section"])
        if category is None:
            discarded_irrelevant += 1
            continue

        # ۴. غنی‌سازی هوشمند (FR-E01..FR-E06)
        province = detect_province(norm_full)
        strategic_asset = detect_strategic_asset(norm_full)
        stance = detect_stance(norm_full)
        crisis_score = compute_crisis_score(norm_full, stance, strategic_asset)
        severity = score_to_severity(crisis_score)
        jalali_date = to_jalali_str(item["timestamp"])

        seen_ids.add(article_id)
        seen_titles.add(norm_title)

        enriched_articles.append({
            "id": article_id,
            "title": display_title,
            "summary": display_summary,
            "link": item["link"],
            "agency": item["agency"],
            "section": item["section"],
            "category": category,
            "province": province,
            "strategic_asset": strategic_asset,
            "stance": stance,
            "crisis_score": crisis_score,
            "severity": severity,
            "timestamp": int(item["timestamp"]),
            "jalali_date": jalali_date,
        })

    # ادغام ایمن با اخبار قبلی برای حفظ تاریخچه در صورت کندی موقت برخی فیدها (NFR-R03)
    existing_articles = load_existing_articles(OUTPUT_FILE)
    for old_art in existing_articles:
        old_id = old_art.get("id")
        old_norm_title = normalize_persian(old_art.get("title", ""), for_matching=True)
        if old_id and old_id not in seen_ids and old_norm_title not in seen_titles:
            seen_ids.add(old_id)
            seen_titles.add(old_norm_title)
            enriched_articles.append(old_art)

    # مرتب‌سازی نزولی بر اساس زمان و اعمال سقف ۱۵۰ خبر (FR-FL05)
    enriched_articles.sort(key=lambda x: x.get("timestamp", 0), reverse=True)
    final_articles = enriched_articles[:MAX_ARTICLES]

    now_ts = int(time.time())
    stats = build_statistics(final_articles, now_ts)

    payload: Dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "last_updated": to_jalali_str(now_ts),
        "generated_at": now_ts,
        "statistics": stats,
        "category_meta": CATEGORY_META,
        "news": final_articles,
    }

    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    elapsed = time.time() - start_time
    logger.info(
        "📊 گزارش فیلترینگ: تکراری=%d | لیست سیاه=%d | نامرتبط=%d | تایید نهایی=%d",
        discarded_duplicate,
        discarded_blacklist,
        discarded_irrelevant,
        len(final_articles),
    )
    logger.info(
        "✅ فایل %s با موفقیت ذخیره شد (بحرانی=%d، هشدار=%d، عادی=%d) در %.2f ثانیه.",
        OUTPUT_FILE,
        stats["critical_count"],
        stats["warning_count"],
        stats["normal_count"],
        elapsed,
    )
    return 0


if __name__ == "__main__":
    sys.exit(run_pipeline())

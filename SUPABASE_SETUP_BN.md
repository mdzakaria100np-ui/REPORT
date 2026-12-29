# Supabase ও Netlify সেটআপ গাইড (LB Hospital Management System)

এই অ্যাপটি এখন **Supabase (PostgreSQL + Auth)** এবং **Netlify** দিয়ে সরাসরি লাইভ করার জন্য সম্পূর্ণ প্রস্তুত। নিচের ধাপগুলো ক্রমানুসারে করুন:

---

## ধাপ ১: Supabase প্রজেক্ট তৈরি ও ডাটাবেস সেটআপ
1. [supabase.com](https://supabase.com)-এ লগইন করে **New Project** তৈরি করুন।
   - **Region:** `Singapore (ap-southeast-1)` (বাংলাদেশের জন্য সবচেয়ে দ্রুত)।
   - একটি শক্তিশালী Database Password সেভ করে রাখুন।
2. বাম মেনু থেকে **SQL Editor → New Query**-এ যান।
3. এই প্রজেক্টের `supabase/schema.sql` ফাইলের **সম্পূর্ণ লেখা কপি করে পেস্ট করুন** এবং **Run** ক্লিক করুন।
   - এতে ২৪টি টেবিল, ডুয়াল সিরিয়াল (`রোগী দেখানো` ও `রিপোর্ট দেখানো`) সুরক্ষা এবং সব সিকিউরিটি পলিসি (RLS) তৈরি হবে।
4. **Authentication → Providers** থেকে চালু করুন:
   - **Email** (Enabled)
   - **Google** (Enabled — Google Cloud Console থেকে OAuth Client ID ও Secret যুক্ত করুন)
5. **Project Settings → API** থেকে নিচের ২টি মান কপি করে রাখুন:
   - `Project URL` → `VITE_SUPABASE_URL`
   - `anon public key` → `VITE_SUPABASE_ANON_KEY`

---

## ধাপ ২: GitHub-এ কোড পুশ ও Netlify লাইভ
1. এই প্রজেক্টটি আপনার GitHub অ্যাকাউন্টে একটি **Private Repository**-তে পুশ করুন।
2. [netlify.com](https://netlify.com)-এ লগইন করে **Add new site → Import an existing project → GitHub** নির্বাচন করুন।
3. বিল্ড সেটিংস স্বয়ংক্রিয়ভাবে `netlify.toml` থেকে নেবে (`npm run build` এবং `dist`)।
4. **Site configuration → Environment variables**-এ গিয়ে নিচের ২টি ভেরিয়েবল যুক্ত করুন:
   - `VITE_SUPABASE_URL` = আপনার Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = আপনার Supabase anon public key
5. **Deploy site** ক্লিক করুন। লাইভ হয়ে গেলে একটি `https://your-site.netlify.app` লিংক পাবেন।

---

## ধাপ ৩: Supabase-এ Netlify ডোমেইন যুক্ত করা (খুবই জরুরি)
1. Supabase Dashboard → **Authentication → URL Configuration**-এ যান।
2. **Site URL**-এ বসান: `https://your-site.netlify.app`
3. **Redirect URLs**-এ যুক্ত করুন: `https://your-site.netlify.app/**`
4. **Save** করুন।

---

## প্রথমবার সুপার অ্যাডমিন লগইন
- `mdzakaria100np@gmail.com` ইমেইলটি স্বয়ংক্রিয়ভাবে **Super Admin** হিসেবে নির্ধারিত আছে।
- এই ইমেইল দিয়ে Supabase Authentication-এ অ্যাকাউন্ট তৈরি করে ভেরিফাই করুন (অথবা Google দিয়ে লগইন করুন) — প্রথম লগইনেই সুপার অ্যাডমিন প্রোফাইল, ডিফল্ট সেটিংস ও রোল স্বয়ংক্রিয়ভাবে তৈরি হয়ে যাবে।
- এরপর **Settings → টেস্ট ক্যাটাগরি ও রোল তৈরি করুন** বাটনে ক্লিক করে ৮টি ক্যাটাগরি ইনিশিয়ালাইজ করুন এবং **Users** পেজ থেকে স্টাফদের অ্যাকাউন্ট যোগ করুন।

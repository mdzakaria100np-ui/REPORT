import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Coffee,
  Copy,
  Edit2,
  ExternalLink,
  FileSpreadsheet,
  Heart,
  MapPin,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { isSupabaseConfigured, sbGetDoc, sbSetDoc } from '../lib/supabase';
import { exportToExcel } from '../utils/exportUtils';
import { formatBDT, getDhakaDateString } from '../utils/timezone';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { FmBookingPanel } from '../components/FmBookingPanel';

type MenuCategory =
  | 'Set Menu & Combo'
  | 'Burger Item'
  | 'Pizza Item'
  | 'Pasta Item'
  | 'Chowmein Item'
  | 'Soup Item'
  | 'Chicken Item'
  | 'Chinese & Snacks'
  | 'Fried Rice'
  | 'Fish Item'
  | 'Prawn Item'
  | 'Beef Item'
  | 'Bangla Item'
  | 'Biryani'
  | 'Salad Item'
  | 'Juice Item'
  | 'Coffee & Drinks';

interface FoodMenuItem {
  id: string;
  category: MenuCategory;
  name: string;
  portion: string;
  description: string;
  price: number;
  priceText?: string;
}

interface HighlightCard {
  id: string;
  title: string;
  description: string;
}

interface FmRestaurantProfile {
  menuTitle: string;
  restaurantNameBn: string;
  restaurantNameEn: string;
  tagline: string;
  welcomeHeadline: string;
  welcomeDescription: string;
  cuisineSummaryLine: string;
  eventBookingNote: string;
  addressBn: string;
  addressEn: string;
  phones: string[];
  mapsLabel: string;
  mapsUrl: string;
  bookingCtaTitle: string;
  bookingCtaText: string;
  footerClosing: string;
  footerCredit: string;
  attractions: string[];
  cuisineHighlights: string[];
  idealFor: string[];
  atmosphereHighlights: HighlightCard[];
  items: FoodMenuItem[];
  updatedAtLabel?: string;
}

const SETTINGS_DOC_ID = 'fm_restaurant_profile';
const LOCAL_STORAGE_KEY = 'lb_hospital_fm_restaurant_profile_v1';

const CATEGORY_ORDER: MenuCategory[] = [
  'Set Menu & Combo',
  'Burger Item',
  'Pizza Item',
  'Pasta Item',
  'Chowmein Item',
  'Soup Item',
  'Chicken Item',
  'Chinese & Snacks',
  'Fried Rice',
  'Fish Item',
  'Prawn Item',
  'Beef Item',
  'Bangla Item',
  'Biryani',
  'Salad Item',
  'Juice Item',
  'Coffee & Drinks',
];

const CATEGORY_BN: Record<MenuCategory, string> = {
  'Set Menu & Combo': 'সেট মেনু ও কম্বো',
  'Burger Item': 'বার্গার আইটেম',
  'Pizza Item': 'পিজ্জা আইটেম (৬ / ৮ / ১২ ইঞ্চি)',
  'Pasta Item': 'পাস্তা আইটেম',
  'Chowmein Item': 'চাউমিন আইটেম',
  'Soup Item': 'স্যুপ আইটেম',
  'Chicken Item': 'চিকেন আইটেম',
  'Chinese & Snacks': 'চাইনিজ ও স্ন্যাকস',
  'Fried Rice': 'ফ্রাইড রাইস',
  'Fish Item': 'ফিশ আইটেম',
  'Prawn Item': 'প্রন (চিংড়ি) আইটেম',
  'Beef Item': 'বিফ আইটেম',
  'Bangla Item': 'বাংলা খাবার',
  Biryani: 'বিরিয়ানি',
  'Salad Item': 'সালাদ আইটেম',
  'Juice Item': 'ফ্রেশ জুস',
  'Coffee & Drinks': 'কফি, শেক ও পানীয়',
};

const CATEGORY_BADGE: Record<MenuCategory, string> = {
  'Set Menu & Combo': 'bg-amber-100 text-[#7A2B06] border-amber-300',
  'Burger Item': 'bg-orange-100 text-[#9A3406] border-orange-300',
  'Pizza Item': 'bg-red-100 text-red-900 border-red-200',
  'Pasta Item': 'bg-yellow-100 text-yellow-900 border-yellow-300',
  'Chowmein Item': 'bg-amber-50 text-amber-900 border-amber-200',
  'Soup Item': 'bg-orange-50 text-orange-900 border-orange-200',
  'Chicken Item': 'bg-rose-50 text-rose-900 border-rose-200',
  'Chinese & Snacks': 'bg-emerald-50 text-emerald-900 border-emerald-200',
  'Fried Rice': 'bg-lime-50 text-lime-900 border-lime-200',
  'Fish Item': 'bg-sky-50 text-sky-900 border-sky-200',
  'Prawn Item': 'bg-cyan-50 text-cyan-900 border-cyan-200',
  'Beef Item': 'bg-stone-100 text-stone-900 border-stone-300',
  'Bangla Item': 'bg-teal-50 text-teal-900 border-teal-200',
  Biryani: 'bg-amber-100 text-[#5C1F05] border-amber-300',
  'Salad Item': 'bg-green-50 text-green-900 border-green-200',
  'Juice Item': 'bg-orange-50 text-[#9A3406] border-orange-200',
  'Coffee & Drinks': 'bg-stone-100 text-[#5C1F05] border-stone-300',
};

const DEFAULT_RESTAURANT_PROFILE: FmRestaurantProfile = {
  menuTitle: 'F.M. রুফটপ গার্ডেন রিভারভিউ রেস্টুরেন্ট',
  restaurantNameBn: 'F.M. রুফটপ গার্ডেন রিভারভিউ রেস্টুরেন্ট',
  restaurantNameEn: 'F.M. Rooftop Garden RiverView Restaurant',
  tagline: 'স্বাদ • পরিবেশ • আড্ডা—সব একসঙ্গে।',
  welcomeHeadline:
    'আপনার যেকোনো বিশেষ মুহূর্তকে আরও রঙিন করতে চলে আসুন F.M. Rooftop Garden RiverView Restaurant-এ!',
  welcomeDescription:
    'বন্ধুদের সাথে জমজমাট আড্ডা, জন্মদিন, অ্যানিভার্সারি, কিংবা যেকোনো করপোরেট ইভেন্ট—খোলা আকাশের নিচে গ্রীন রুফটপ অ্যাম্বিয়েন্সে পার্টি করার অভিজ্ঞতা হবে একদম অনন্য! পরিবার, বন্ধু কিংবা প্রিয়জনদের সঙ্গে সুন্দর সময় কাটাতে চলে আসুন F.M. রুফটপ গার্ডেন রিভারভিউ রেস্টুরেন্টে। মনোরম পরিবেশ, রিভার ভিউ এবং সুস্বাদু খাবারের এক দারুণ সমন্বয় অপেক্ষা করছে আপনার জন্য।',
  cuisineSummaryLine:
    'চাইনিজ-ইন্ডিয়ান, বাংলা খাবার সহ সকল প্রকার ফাস্টফুড খাবারের সু-ব্যবস্থা আছে।',
  eventBookingNote:
    'কমিউনিটি সেন্টার ও রুফটপ গার্ডেনে বিবাহ, জন্মদিন, অ্যানিভার্সারি ও করপোরেট ইভেন্টসহ সকল প্রকার অনুষ্ঠানের আয়োজন করা হয়।',
  addressBn: 'F.M. টাওয়ার (৬ষ্ঠ তলা), মেইন রোড, নওয়াপাড়া, অভয়নগর, যশোর',
  addressEn: 'F.M. Tower (6th Floor), Main Road, Noapara, Abhaynagar, Jessore',
  phones: ['01711-488340', '01908-839380', '01729-253888'],
  mapsLabel: 'F.M. Rooftop Garden RiverView Restaurant-এর লোকেশন দেখুন',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Noapara+Main+Road+Abhaynagar+Jessore',
  bookingCtaTitle: 'আজই টেবিল বা প্রাইভেট ইভেন্ট বুক করুন!',
  bookingCtaText:
    'আপনার বিশেষ দিনটি স্মরণীয় করে রাখতে আজই টেবিল বুক করুন অথবা প্রাইভেট ইভেন্টের জন্য যোগাযোগ করুন আমাদের সাথে! পার্টি হোক মুক্ত বাতাসে, সুস্বাদু খাবারের সাথে!',
  footerClosing:
    'খাবার হোক সুস্বাদু, সময় হোক স্মরণীয়! — F.M. রুফটপ গার্ডেন রিভারভিউ রেস্টুরেন্ট',
  footerCredit: '© F.M. Tower | Creative & Design: Md Zakaria',
  attractions: [
    'আমাদের অভিজ্ঞ শেফদের হাতে তৈরি সেরা স্বাদের খাবার',
    'মনোরম রুফটপ ভিউ: শহরের কোলাহল এড়িয়ে চমৎকার পরিবেশ ও ফটোজেনিক কর্নার',
    'কাস্টমাইজড ইভেন্ট ডেকোরেশন: আপনার পছন্দ অনুযায়ী পার্টি ও ইভেন্ট সাজানোর সুবিধা',
    'খোলা আকাশের নিচে গ্রীন রুফটপ অ্যাম্বিয়েন্স ও মনোমুগ্ধকর রিভার ভিউ',
    'জন্মদিন, অ্যানিভার্সারি, বিবাহ ও করপোরেট ইভেন্ট আয়োজনের সু-ব্যবস্থা',
  ],
  cuisineHighlights: [
    'চাইনিজ খাবার',
    'ইন্ডিয়ান খাবার',
    'বাংলা খাবার',
    'বার্গার ও ফাস্টফুড',
    'পিজ্জা ও অন্যান্য ফাস্টফুড',
    'স্ন্যাকস ও হালকা খাবার',
    'চা, কফি ও বিভিন্ন পানীয়',
    'সহ সকল প্রকার সুস্বাদু খাবারের আয়োজন',
  ],
  idealFor: [
    'পরিবারের সঙ্গে সময় কাটাতে',
    'প্রিয়জনের সঙ্গে আড্ডা দিতে',
    'বন্ধুদের সঙ্গে গল্প করতে',
    'ছোটখাটো আয়োজন ও গেট-টুগেদারের জন্য',
  ],
  atmosphereHighlights: [
    {
      id: 'at-1',
      title: 'রুফটপ গার্ডেন পরিবেশ',
      description: 'খোলা আকাশের নিচে সবুজ ও শান্তিময় রুফটপ অ্যাম্বিয়েন্স এবং ফটোজেনিক কর্নার।',
    },
    {
      id: 'at-2',
      title: 'মনোমুগ্ধকর রিভার ভিউ',
      description: 'সুস্বাদু খাবারের সাথে নদীর মনোরম দৃশ্য উপভোগ করার অনন্য ঠিকানা।',
    },
    {
      id: 'at-3',
      title: 'বিভিন্ন ধরনের খাবারের আয়োজন',
      description: 'চাইনিজ, ইন্ডিয়ান, বাংলা, পিজ্জা, বার্গার, স্ন্যাকস ও কফি—সব এক ছাদের নিচে।',
    },
    {
      id: 'at-4',
      title: 'পরিবারবান্ধব পরিবেশ',
      description: 'পরিবার, বন্ধু ও কর্পোরেট অতিথিদের জন্য নিরাপদ ও আরামদায়ক বসার ব্যবস্থা।',
    },
  ],
  items: [
    // Set Menu & Combo
    {
      id: 'fd-combo-1',
      category: 'Set Menu & Combo',
      name: 'Breakfast Combo',
      portion: '1:1',
      description: 'Parata 2 Pcs, Vaji, Dal, Egg',
      price: 120,
    },
    {
      id: 'fd-combo-2',
      category: 'Set Menu & Combo',
      name: 'Khichuri Combo',
      portion: '1:1',
      description: 'Khichuri Bhuna, Egg, Begun Vaji, Jhal Bharta, Salad',
      price: 200,
    },
    {
      id: 'fd-combo-3',
      category: 'Set Menu & Combo',
      name: 'Special Khichuri Combo',
      portion: '1:1',
      description: 'Khichuri Bhuna, Egg, Begun Vaji, Jhal Bharta, Hilsa Fish Vaji, Salad, Soft Drinks',
      price: 350,
    },
    {
      id: 'fd-combo-4',
      category: 'Set Menu & Combo',
      name: 'Set Menu-01',
      portion: '1:1',
      description: 'Egg Fried Rice, Chicken Masala, Chicken Vegetable, Prawns Fry, Salad, Soft Drinks',
      price: 300,
    },
    {
      id: 'fd-combo-5',
      category: 'Set Menu & Combo',
      name: 'Set Menu-02',
      portion: '1:1',
      description: 'Special Rice, Mixed Vegetable, Chicken Fry, Thai Soup, French Fry, Chicken Dopiaza, Soft Drinks',
      price: 400,
    },

    // Burger Item
    { id: 'fd-brg-1', category: 'Burger Item', name: 'Chicken Burger', portion: '1 Pcs', description: '', price: 130 },
    { id: 'fd-brg-2', category: 'Burger Item', name: 'Naga Burger', portion: '1 Pcs', description: '', price: 160 },
    { id: 'fd-brg-3', category: 'Burger Item', name: 'Special Burger', portion: '1 Pcs', description: '', price: 170 },
    { id: 'fd-brg-4', category: 'Burger Item', name: 'Crispy Burger', portion: '1 Pcs', description: '', price: 200 },

    // Pizza Item (6 / 8 / 12 inch)
    {
      id: 'fd-piz-1',
      category: 'Pizza Item',
      name: 'Special Pizza',
      portion: '6" / 8" / 12"',
      description: '6 inc: ৳270 · 8 inc: ৳360 · 12 inc: ৳550',
      price: 270,
      priceText: '6": ৳270 | 8": ৳360 | 12": ৳550',
    },
    {
      id: 'fd-piz-2',
      category: 'Pizza Item',
      name: 'Italian Pizza',
      portion: '6" / 8" / 12"',
      description: '6 inc: ৳350 · 8 inc: ৳370 · 12 inc: ৳560',
      price: 350,
      priceText: '6": ৳350 | 8": ৳370 | 12": ৳560',
    },
    {
      id: 'fd-piz-3',
      category: 'Pizza Item',
      name: 'Chicken Pizza',
      portion: '6" / 8" / 12"',
      description: '6 inc: ৳290 · 8 inc: ৳360 · 12 inc: ৳470',
      price: 290,
      priceText: '6": ৳290 | 8": ৳360 | 12": ৳470',
    },
    {
      id: 'fd-piz-4',
      category: 'Pizza Item',
      name: 'Hot Pizza',
      portion: '6" / 8" / 12"',
      description: '6 inc: ৳330 · 8 inc: ৳360 · 12 inc: ৳500',
      price: 330,
      priceText: '6": ৳330 | 8": ৳360 | 12": ৳500',
    },
    {
      id: 'fd-piz-5',
      category: 'Pizza Item',
      name: 'Naga Pizza',
      portion: '6" / 8" / 12"',
      description: '6 inc: ৳380 · 8 inc: ৳440 · 12 inc: ৳570',
      price: 380,
      priceText: '6": ৳380 | 8": ৳440 | 12": ৳570',
    },
    {
      id: 'fd-piz-6',
      category: 'Pizza Item',
      name: 'Mixed Pizza',
      portion: '6" / 8" / 12"',
      description: '6 inc: ৳400 · 8 inc: ৳580 · 12 inc: ৳700',
      price: 400,
      priceText: '6": ৳400 | 8": ৳580 | 12": ৳700',
    },

    // Pasta Item
    { id: 'fd-pst-1', category: 'Pasta Item', name: 'Chicken Pasta', portion: '1:3', description: '', price: 300 },
    { id: 'fd-pst-2', category: 'Pasta Item', name: 'Italian Pasta', portion: '1:3', description: '', price: 300 },
    { id: 'fd-pst-3', category: 'Pasta Item', name: 'Cream Pasta', portion: '1:3', description: '', price: 350 },
    { id: 'fd-pst-4', category: 'Pasta Item', name: 'Special Pasta', portion: '1:3', description: '', price: 400 },
    { id: 'fd-pst-5', category: 'Pasta Item', name: 'Oven Baked Pasta', portion: '1:3', description: '', price: 400 },
    { id: 'fd-pst-6', category: 'Pasta Item', name: 'Mixed Pasta', portion: '1:3', description: '', price: 400 },

    // Chowmein Item
    { id: 'fd-chw-1', category: 'Chowmein Item', name: 'Vegetable Chowmein', portion: '1:3', description: '', price: 250 },
    { id: 'fd-chw-2', category: 'Chowmein Item', name: 'Egg Chowmein', portion: '1:3', description: '', price: 300 },
    { id: 'fd-chw-3', category: 'Chowmein Item', name: 'Masala Chowmein', portion: '1:3', description: '', price: 340 },
    { id: 'fd-chw-4', category: 'Chowmein Item', name: 'Prawns Chowmein', portion: '1:3', description: '', price: 350 },
    { id: 'fd-chw-5', category: 'Chowmein Item', name: 'Beef Chowmein', portion: '1:3', description: '', price: 380 },
    { id: 'fd-chw-6', category: 'Chowmein Item', name: 'Chicken Chowmein', portion: '1:3', description: '', price: 380 },
    { id: 'fd-chw-7', category: 'Chowmein Item', name: 'Naga Chowmein', portion: '1:3', description: '', price: 380 },
    { id: 'fd-chw-8', category: 'Chowmein Item', name: 'Special Chowmein', portion: '1:3', description: '', price: 400 },
    { id: 'fd-chw-9', category: 'Chowmein Item', name: 'Mixed Chowmein', portion: '1:3', description: '', price: 400 },

    // Soup Item
    { id: 'fd-sup-1', category: 'Soup Item', name: 'Thai Soup', portion: '1:1 / 1:3', description: '1:1: ৳120 · 1:3: ৳350', price: 120, priceText: '1:1: ৳120 | 1:3: ৳350' },
    { id: 'fd-sup-2', category: 'Soup Item', name: 'Corn Soup', portion: '1:1 / 1:3', description: '1:1: ৳100 · 1:3: ৳270', price: 100, priceText: '1:1: ৳100 | 1:3: ৳270' },
    { id: 'fd-sup-3', category: 'Soup Item', name: 'Cream Soup', portion: '1:1 / 1:3', description: '1:1: ৳130 · 1:3: ৳360', price: 130, priceText: '1:1: ৳130 | 1:3: ৳360' },
    { id: 'fd-sup-4', category: 'Soup Item', name: 'Chi Chu Youg Soup', portion: '1:1 / 1:3', description: '1:1: ৳150 · 1:3: ৳400', price: 150, priceText: '1:1: ৳150 | 1:3: ৳400' },
    { id: 'fd-sup-5', category: 'Soup Item', name: 'Thai Clear Soup', portion: '1:1 / 1:3', description: '1:1: ৳150 · 1:3: ৳380', price: 150, priceText: '1:1: ৳150 | 1:3: ৳380' },

    // Chicken Item
    { id: 'fd-chk-1', category: 'Chicken Item', name: 'Thai Chicken Fry', portion: '4 Pcs', description: '', price: 230 },
    { id: 'fd-chk-2', category: 'Chicken Item', name: 'Thai Chicken Fry', portion: '8 Pcs', description: '', price: 430 },
    { id: 'fd-chk-3', category: 'Chicken Item', name: 'Crispy Chicken Fry', portion: '1 Pcs', description: '', price: 130 },
    { id: 'fd-chk-4', category: 'Chicken Item', name: 'Chicken Dopiaza', portion: '1:3', description: '', price: 480 },
    { id: 'fd-chk-5', category: 'Chicken Item', name: 'Chicken Chili Onion', portion: '1:3', description: '', price: 290 },
    { id: 'fd-chk-6', category: 'Chicken Item', name: 'Chicken Dry Chili', portion: '1:3', description: '', price: 340 },
    { id: 'fd-chk-7', category: 'Chicken Item', name: 'Chicken Jhal Fry', portion: '1:3', description: '', price: 380 },
    { id: 'fd-chk-8', category: 'Chicken Item', name: 'Chicken Masala', portion: '1:3', description: '', price: 460 },
    { id: 'fd-chk-9', category: 'Chicken Item', name: 'Chicken Ball', portion: '8 Pcs', description: '', price: 200 },
    { id: 'fd-chk-10', category: 'Chicken Item', name: 'Sweet & Sour Chicken Ball', portion: '1:3', description: '', price: 250 },
    { id: 'fd-chk-11', category: 'Chicken Item', name: 'Chicken Cheesling', portion: '1:3', description: '', price: 550 },
    { id: 'fd-chk-12', category: 'Chicken Item', name: 'Chicken Shashlik', portion: '2 Pcs', description: '', price: 200 },
    { id: 'fd-chk-13', category: 'Chicken Item', name: 'Chicken Cutlet', portion: '1:3', description: '', price: 300 },

    // Chinese & Snacks
    { id: 'fd-snk-1', category: 'Chinese & Snacks', name: 'Onthon', portion: '4 Pcs', description: '', price: 110 },
    { id: 'fd-snk-2', category: 'Chinese & Snacks', name: 'Onthon', portion: '8 Pcs', description: '', price: 200 },
    { id: 'fd-snk-3', category: 'Chinese & Snacks', name: 'Chicken Sandwich', portion: '1 Pcs', description: '', price: 140 },
    { id: 'fd-snk-4', category: 'Chinese & Snacks', name: 'Chicken Shawarma', portion: '1 Pcs', description: 'Shourma', price: 180 },
    { id: 'fd-snk-5', category: 'Chinese & Snacks', name: 'Sub Sandwich', portion: '1 Pcs', description: '', price: 150 },
    { id: 'fd-snk-6', category: 'Chinese & Snacks', name: 'Chicken Roll', portion: '4 Pcs', description: '', price: 200 },
    { id: 'fd-snk-7', category: 'Chinese & Snacks', name: 'Chicken Roll', portion: '8 Pcs', description: '', price: 300 },
    { id: 'fd-snk-8', category: 'Chinese & Snacks', name: 'Chi Chu Fry Full', portion: '1:2', description: '', price: 100 },
    { id: 'fd-snk-9', category: 'Chinese & Snacks', name: 'French Fry Full', portion: 'Full', description: '', price: 200 },
    { id: 'fd-snk-10', category: 'Chinese & Snacks', name: 'Meat Box', portion: '1 Box', description: '', price: 180 },
    { id: 'fd-snk-11', category: 'Chinese & Snacks', name: 'Nachos', portion: '1 Plate', description: '', price: 250 },
    { id: 'fd-snk-12', category: 'Chinese & Snacks', name: 'Doi Fuska', portion: '1 Plate', description: '', price: 300 },

    // Fried Rice
    { id: 'fd-fr-1', category: 'Fried Rice', name: 'Steam Rice', portion: '1:3', description: '', price: 150 },
    { id: 'fd-fr-2', category: 'Fried Rice', name: 'Egg Fried Rice', portion: '1:3', description: '', price: 300 },
    { id: 'fd-fr-3', category: 'Fried Rice', name: 'Chicken Fried Rice', portion: '1:3', description: '', price: 400 },
    { id: 'fd-fr-4', category: 'Fried Rice', name: 'Masala Fried Rice', portion: '1:3', description: '', price: 420 },
    { id: 'fd-fr-5', category: 'Fried Rice', name: 'Special Fried Rice', portion: '1:3', description: '', price: 450 },

    // Fish Item
    { id: 'fd-fsh-1', category: 'Fish Item', name: 'Fish Fry & French Fry', portion: '2 Pcs', description: '', price: 400 },
    { id: 'fd-fsh-2', category: 'Fish Item', name: 'Fish Ball', portion: '1:3', description: '', price: 400 },
    { id: 'fd-fsh-3', category: 'Fish Item', name: 'Fish Finger With French Fry', portion: '8 Pcs', description: '', price: 550 },
    { id: 'fd-fsh-4', category: 'Fish Item', name: 'Fish Cutlet', portion: '1:3', description: '', price: 550 },
    { id: 'fd-fsh-5', category: 'Fish Item', name: 'Sweet & Sawara Fish Ball', portion: '8 Pcs', description: '', price: 550 },
    { id: 'fd-fsh-6', category: 'Fish Item', name: 'Fish Bhuna', portion: '1:3', description: '', price: 550 },
    { id: 'fd-fsh-7', category: 'Fish Item', name: 'Fish Masala', portion: '1:3', description: '', price: 600 },
    { id: 'fd-fsh-8', category: 'Fish Item', name: 'Fish Dopiaza', portion: '1:3', description: '', price: 630 },

    // Prawn Item
    { id: 'fd-prn-1', category: 'Prawn Item', name: 'Prawns Ball', portion: '4 Pcs', description: '', price: 180 },
    { id: 'fd-prn-2', category: 'Prawn Item', name: 'Prawns Fry', portion: '4 Pcs', description: '', price: 230 },
    { id: 'fd-prn-3', category: 'Prawn Item', name: 'Prawns Ball', portion: '8 Pcs', description: '', price: 340 },
    { id: 'fd-prn-4', category: 'Prawn Item', name: 'Prawns Cheese Ball', portion: '8 Pcs', description: '', price: 380 },
    { id: 'fd-prn-5', category: 'Prawn Item', name: 'Prawns Fry', portion: '8 Pcs', description: '', price: 430 },
    { id: 'fd-prn-6', category: 'Prawn Item', name: 'Prawns Bhuna', portion: '1:3', description: '', price: 470 },
    { id: 'fd-prn-7', category: 'Prawn Item', name: 'Prawns Masala', portion: '1:3', description: '', price: 480 },
    { id: 'fd-prn-8', category: 'Prawn Item', name: 'Prawns Dopiaza', portion: '1:3', description: '', price: 530 },

    // Beef Item
    { id: 'fd-bef-1', category: 'Beef Item', name: 'Beef Bhuna', portion: '1:1', description: '', price: 350 },
    { id: 'fd-bef-2', category: 'Beef Item', name: 'Beef Bhuna', portion: '1:3', description: '', price: 850 },
    { id: 'fd-bef-3', category: 'Beef Item', name: 'Beef Cutlet', portion: '1:1', description: '', price: 460 },
    { id: 'fd-bef-4', category: 'Beef Item', name: 'Beef Chili Onion', portion: '1:3', description: '', price: 550 },
    { id: 'fd-bef-5', category: 'Beef Item', name: 'Beef Chili Dry & Mushroom', portion: '1:3', description: '', price: 650 },
    { id: 'fd-bef-6', category: 'Beef Item', name: 'Beef Cheesling', portion: '1:3', description: '', price: 750 },
    { id: 'fd-bef-7', category: 'Beef Item', name: 'Beef Dopiaza', portion: '1:3', description: '', price: 850 },

    // Bangla Item
    { id: 'fd-bng-1', category: 'Bangla Item', name: 'Plain Rice', portion: '1:3', description: '', price: 140 },
    { id: 'fd-bng-2', category: 'Bangla Item', name: 'Vegetable', portion: '1:3', description: '', price: 140 },
    { id: 'fd-bng-3', category: 'Bangla Item', name: 'Chicken Roast', portion: '1:1', description: '', price: 150 },
    { id: 'fd-bng-4', category: 'Bangla Item', name: 'Rui Fish', portion: '1 Pcs', description: '', price: 200 },
    { id: 'fd-bng-5', category: 'Bangla Item', name: 'Vatki Fish', portion: '1 Pcs', description: '', price: 230 },
    { id: 'fd-bng-6', category: 'Bangla Item', name: 'Hilsa Fish', portion: '1 Pcs', description: '', price: 280 },
    { id: 'fd-bng-7', category: 'Bangla Item', name: 'Rupchanda Fish', portion: '1 Pcs', description: '', price: 350 },
    { id: 'fd-bng-8', category: 'Bangla Item', name: 'Chicken Curry Dish', portion: 'Dish', description: 'Kari', price: 430 },

    // Biryani
    { id: 'fd-bir-1', category: 'Biryani', name: 'Chicken Biryani Full', portion: 'Full', description: '', price: 370 },
    { id: 'fd-bir-2', category: 'Biryani', name: 'Beef Biryani Full', portion: 'Full', description: '', price: 450 },
    { id: 'fd-bir-3', category: 'Biryani', name: 'Mutton Biryani Full', portion: 'Full', description: '', price: 560 },

    // Salad Item
    { id: 'fd-sal-1', category: 'Salad Item', name: 'Green Salad', portion: '1 Plate', description: '', price: 90 },
    { id: 'fd-sal-2', category: 'Salad Item', name: 'Chicken Chichu Young Salad', portion: '1 Plate', description: '', price: 370 },
    { id: 'fd-sal-3', category: 'Salad Item', name: 'Chicken Cashewnut Salad', portion: '1 Plate', description: '', price: 430 },
    { id: 'fd-sal-4', category: 'Salad Item', name: 'Russian Salad', portion: '1 Plate', description: '', price: 450 },

    // Juice Item
    { id: 'fd-juc-1', category: 'Juice Item', name: 'Mango Juice', portion: '1 Glass', description: '', price: 120 },
    { id: 'fd-juc-2', category: 'Juice Item', name: 'Banana Juice', portion: '1 Glass', description: '', price: 140 },
    { id: 'fd-juc-3', category: 'Juice Item', name: 'Papaya Juice', portion: '1 Glass', description: '', price: 140 },
    { id: 'fd-juc-4', category: 'Juice Item', name: 'Apple Juice', portion: '1 Glass', description: '', price: 140 },
    { id: 'fd-juc-5', category: 'Juice Item', name: 'Orange Juice', portion: '1 Glass', description: '', price: 150 },
    { id: 'fd-juc-6', category: 'Juice Item', name: 'Malta Juice', portion: '1 Glass', description: '', price: 150 },

    // Coffee & Drinks
    { id: 'fd-cof-1', category: 'Coffee & Drinks', name: 'Black Coffee', portion: '1 Cup', description: '', price: 30 },
    { id: 'fd-cof-2', category: 'Coffee & Drinks', name: 'Hot Coffee', portion: '1 Cup', description: '', price: 70 },
    { id: 'fd-cof-3', category: 'Coffee & Drinks', name: 'Cold Coffee', portion: '1 Glass', description: '', price: 130 },
    { id: 'fd-cof-4', category: 'Coffee & Drinks', name: 'Lassi', portion: '1 Glass', description: '', price: 130 },
    { id: 'fd-cof-5', category: 'Coffee & Drinks', name: 'Vanilla Shake', portion: '1 Glass', description: '', price: 140 },
    { id: 'fd-cof-6', category: 'Coffee & Drinks', name: 'Chocolate Coffee', portion: '1 Glass', description: '', price: 150 },
    { id: 'fd-cof-7', category: 'Coffee & Drinks', name: 'Vanilla Milk Shake', portion: '1 Glass', description: '', price: 150 },
    { id: 'fd-cof-8', category: 'Coffee & Drinks', name: 'Faluda', portion: '1 Glass', description: '', price: 150 },
  ],
};

function sanitizeProfile(raw: Partial<FmRestaurantProfile> | null | undefined): FmRestaurantProfile {
  if (!raw || typeof raw !== 'object') return DEFAULT_RESTAURANT_PROFILE;
  return {
    ...DEFAULT_RESTAURANT_PROFILE,
    ...raw,
    phones:
      Array.isArray(raw.phones) && raw.phones.length > 0
        ? raw.phones.map((p) => String(p))
        : DEFAULT_RESTAURANT_PROFILE.phones,
    attractions: Array.isArray(raw.attractions)
      ? raw.attractions.map((a) => String(a))
      : DEFAULT_RESTAURANT_PROFILE.attractions,
    cuisineHighlights: Array.isArray(raw.cuisineHighlights)
      ? raw.cuisineHighlights.map((c) => String(c))
      : DEFAULT_RESTAURANT_PROFILE.cuisineHighlights,
    idealFor: Array.isArray(raw.idealFor)
      ? raw.idealFor.map((i) => String(i))
      : DEFAULT_RESTAURANT_PROFILE.idealFor,
    atmosphereHighlights: Array.isArray(raw.atmosphereHighlights)
      ? raw.atmosphereHighlights
      : DEFAULT_RESTAURANT_PROFILE.atmosphereHighlights,
    items: Array.isArray(raw.items)
      ? raw.items.map((item, idx) => ({
          id: item.id || `fd-${idx + 1}`,
          category: CATEGORY_ORDER.includes(item.category as MenuCategory)
            ? (item.category as MenuCategory)
            : 'Chinese & Snacks',
          name: String(item.name || ''),
          portion: String(item.portion || ''),
          description: String(item.description || ''),
          price: Number(item.price) || 0,
          priceText: item.priceText ? String(item.priceText) : '',
        }))
      : DEFAULT_RESTAURANT_PROFILE.items,
  };
}

function normalizeTel(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  return digits.replace(/^০/, '0');
}

interface FmRestaurantPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function FmRestaurantPage({ onToast }: FmRestaurantPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();

  const [profile, setProfile] = useState<FmRestaurantProfile>(() => {
    try {
      const cached = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) return sanitizeProfile(JSON.parse(cached));
    } catch {
      // ignore storage errors
    }
    return DEFAULT_RESTAURANT_PROFILE;
  });

  const [loadingRemote, setLoadingRemote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editTab, setEditTab] = useState<'general' | 'menu' | 'features'>('general');
  const [draft, setDraft] = useState<FmRestaurantProfile>(profile);
  const [printPreview, setPrintPreview] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | MenuCategory>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [editorCatFilter, setEditorCatFilter] = useState<'ALL' | MenuCategory>('ALL');

  // Quick add controls in editor
  const [newItem, setNewItem] = useState<Omit<FoodMenuItem, 'id'>>({
    category: 'Set Menu & Combo',
    name: '',
    portion: '1:1',
    description: '',
    price: 200,
    priceText: '',
  });
  const [newAttraction, setNewAttraction] = useState('');
  const [newCuisine, setNewCuisine] = useState('');
  const [newIdealFor, setNewIdealFor] = useState('');
  const [newPhone, setNewPhone] = useState('');

  // Load saved profile from Supabase settings table (accessible to all active staff for SELECT)
  useEffect(() => {
    if (demoMode || !isSupabaseConfigured) return;
    let active = true;
    const load = async () => {
      setLoadingRemote(true);
      try {
        const doc = await sbGetDoc<FmRestaurantProfile>('settings', SETTINGS_DOC_ID);
        if (active && doc) {
          const merged = sanitizeProfile(doc);
          setProfile(merged);
          setDraft(merged);
          try {
            window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
        }
      } catch (err) {
        console.warn('Could not load remote FM Restaurant profile:', err);
      } finally {
        if (active) setLoadingRemote(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [demoMode]);

  const startEdit = (initialTab: 'general' | 'menu' | 'features' = 'general') => {
    if (!isSuperAdmin && !demoMode) return;
    setDraft(JSON.parse(JSON.stringify(profile)) as FmRestaurantProfile);
    setEditTab(initialTab);
    setPrintPreview(false);
    setEditMode(true);
  };

  const handleSave = async () => {
    const cleaned: FmRestaurantProfile = {
      ...draft,
      phones: draft.phones.map((p) => p.trim()).filter(Boolean),
      attractions: draft.attractions.map((a) => a.trim()).filter(Boolean),
      cuisineHighlights: draft.cuisineHighlights.map((c) => c.trim()).filter(Boolean),
      idealFor: draft.idealFor.map((i) => i.trim()).filter(Boolean),
      atmosphereHighlights: draft.atmosphereHighlights.filter((h) => h.title.trim()),
      items: draft.items
        .filter((item) => item.name.trim())
        .map((item) => ({
          ...item,
          name: item.name.trim(),
          portion: item.portion.trim(),
          description: item.description.trim(),
          price: Math.max(0, Number(item.price) || 0),
          priceText: (item.priceText || '').trim(),
        })),
      updatedAtLabel: new Date().toLocaleDateString('en-GB'),
    };

    setSaving(true);
    try {
      try {
        window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cleaned));
      } catch {
        // ignore storage errors
      }

      if (!demoMode && isSupabaseConfigured && isSuperAdmin) {
        await sbSetDoc(
          'settings',
          SETTINGS_DOC_ID,
          cleaned as unknown as Record<string, unknown>,
          userAccount?.uid
        );
        onToast(
          'success',
          lang === 'bn'
            ? 'F.M. রুফটপ রেস্টুরেন্টের সব তথ্য সফলভাবে সার্ভারে সংরক্ষণ হয়েছে।'
            : 'Restaurant information saved to cloud for all users.'
        );
      } else if (!demoMode && isSupabaseConfigured && !isSuperAdmin) {
        onToast(
          'info',
          lang === 'bn'
            ? 'এই ডিভাইসে সংরক্ষণ হয়েছে। সকল কম্পিউটারে আপডেট করতে সুপার অ্যাডমিন অ্যাকাউন্ট দিয়ে সেভ করুন।'
            : 'Saved locally on this device. Super Admin approval is needed to sync globally.'
        );
      } else {
        onToast(
          'success',
          lang === 'bn' ? 'তথ্য সফলভাবে সংরক্ষণ হয়েছে।' : 'Restaurant information saved.'
        );
      }
      setProfile(cleaned);
      setEditMode(false);
    } catch (err) {
      onToast(
        'error',
        (err as Error).message ||
          (lang === 'bn' ? 'সংরক্ষণ করতে সমস্যা হয়েছে।' : 'Failed to save.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    const ok = await confirm({
      title: lang === 'bn' ? 'সতর্কতা! ডিফল্ট তথ্যে ফিরবেন?' : 'Reset to Default Menu?',
      message:
        lang === 'bn'
          ? 'সব এডিট করা তথ্য ও খাবারের তালিকা মুছে মূল ডিফল্ট মেনু (১৭টি ক্যাটাগরির সব খাবারসহ, F.M. ব্র্যান্ডিং) ফিরিয়ে আনা হবে। আপনি কি নিশ্চিত?'
          : 'This will restore all original restaurant details and the full food menu with F.M. branding.',
      confirmText: lang === 'bn' ? 'হ্যাঁ, রিসেট করুন' : 'Yes, Reset',
      cancelText: lang === 'bn' ? 'না, বাতিল' : 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    setDraft(JSON.parse(JSON.stringify(DEFAULT_RESTAURANT_PROFILE)) as FmRestaurantProfile);
    onToast(
      'info',
      lang === 'bn'
        ? 'ডিফল্ট মেনু লোড হয়েছে। স্থায়ী করতে “সংরক্ষণ করুন” চাপুন।'
        : 'Default menu loaded. Click Save to apply.'
    );
  };

  const handleAddItem = () => {
    if (!newItem.name.trim()) {
      onToast('error', lang === 'bn' ? 'খাবারের নাম লিখুন।' : 'Enter item name.');
      return;
    }
    const created: FoodMenuItem = {
      ...newItem,
      id: `fd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: newItem.name.trim(),
      portion: newItem.portion.trim(),
      description: newItem.description.trim(),
      price: Math.max(0, Number(newItem.price) || 0),
      priceText: (newItem.priceText || '').trim(),
    };
    setDraft((prev) => ({ ...prev, items: [...prev.items, created] }));
    setNewItem({
      category: newItem.category,
      name: '',
      portion: '1:1',
      description: '',
      price: 200,
      priceText: '',
    });
  };

  const handleDeleteItem = async (item: FoodMenuItem) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'খাবারের আইটেম মুছে ফেলবেন?' : 'Delete Food Item?',
      message:
        lang === 'bn'
          ? `আপনি কি “${item.name}” (${item.category}) মেনু থেকে মুছে ফেলতে চান?`
          : `Remove "${item.name}" (${item.category}) from the menu?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Delete',
      cancelText: lang === 'bn' ? 'না, থাক' : 'Keep',
      variant: 'danger',
    });
    if (!ok) return;
    setDraft((prev) => ({ ...prev, items: prev.items.filter((x) => x.id !== item.id) }));
  };

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return profile.items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        CATEGORY_BN[item.category].toLowerCase().includes(q) ||
        item.portion.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.priceText || '').toLowerCase().includes(q) ||
        String(item.price).includes(q)
      );
    });
  }, [profile.items, categoryFilter, searchTerm]);

  const groupedItems = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      items: filteredItems.filter((item) => item.category === cat),
    })).filter((g) => g.items.length > 0);
  }, [filteredItems]);

  const stats = useMemo(() => {
    let min = Infinity;
    let max = 0;
    let comboCount = 0;
    const catSet = new Set<MenuCategory>();
    for (const item of profile.items) {
      catSet.add(item.category);
      if (item.category === 'Set Menu & Combo') comboCount += 1;
      if (item.price > 0 && item.price < min) min = item.price;
      if (item.price > max) max = item.price;
    }
    return {
      totalItems: profile.items.length,
      totalCategories: catSet.size,
      comboCount,
      minPrice: min === Infinity ? 0 : min,
      maxPrice: max,
    };
  }, [profile.items]);

  const copyText = async (text: string, key: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast('success', message);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('error', lang === 'bn' ? 'কপি করা যায়নি।' : 'Copy failed.');
    }
  };

  const handleCopyFullDetails = () => {
    const lines: string[] = [
      `🌆🍽️ ${profile.restaurantNameBn} (${profile.restaurantNameEn}) 🌿✨`,
      `${profile.tagline}`,
      '',
      `${profile.welcomeHeadline}`,
      profile.welcomeDescription,
      '',
      '✨ আমাদের বিশেষ আকর্ষণ:',
      ...profile.attractions.map((a) => `• ${a}`),
      '',
      '🍽️ আমাদের খাবারের আয়োজন:',
      ...profile.cuisineHighlights.map((c) => `• ${c}`),
      '',
      '📋 সম্পূর্ণ খাবারের মেনু ও মূল্য তালিকা:',
    ];
    for (const cat of CATEGORY_ORDER) {
      const catItems = profile.items.filter((i) => i.category === cat);
      if (catItems.length === 0) continue;
      lines.push(`\n[${CATEGORY_BN[cat]} — ${cat}]`);
      catItems.forEach((item) => {
        const priceDisplay = item.priceText ? item.priceText : `৳${item.price}`;
        const extra = item.description ? ` (${item.description})` : '';
        lines.push(`• ${item.name}${item.portion ? ` [${item.portion}]` : ''}${extra} — ${priceDisplay}`);
      });
    }
    lines.push(
      '',
      '📍 ঠিকানা ও যোগাযোগ:',
      profile.addressBn,
      profile.addressEn,
      `📲 বুকিং / অর্ডার: ${profile.phones.join(', ')}`,
      '',
      `🗺️ লোকেশন: ${profile.mapsUrl}`,
      '',
      profile.bookingCtaTitle,
      profile.bookingCtaText,
      '',
      profile.footerClosing,
      profile.footerCredit
    );
    copyText(
      lines.join('\n'),
      'full',
      lang === 'bn' ? 'রেস্টুরেন্টের সম্পূর্ণ তথ্য ও মেনু কপি হয়েছে।' : 'Full restaurant details copied.'
    );
  };

  const handleExportExcel = () => {
    const rows = profile.items.map((item, i) => ({ sl: i + 1, ...item }));
    exportToExcel(`fm-rooftop-restaurant-menu-${getDhakaDateString()}`, 'Food Menu', rows, [
      { header: 'Sl', value: (r) => r.sl },
      { header: 'Category', value: (r) => r.category },
      { header: 'Category (BN)', value: (r) => CATEGORY_BN[r.category] },
      { header: 'Item Name', value: (r) => r.name },
      { header: 'Portion / Size', value: (r) => r.portion },
      { header: 'Description', value: (r) => r.description },
      { header: 'Price (BDT)', value: (r) => (r.priceText ? r.priceText : r.price) },
    ]);
  };

  // Dedicated A4 Print View
  if (printPreview) {
    let runningSl = 0;
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-orange-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-bold text-[#5C1F05]">
            {lang === 'bn'
              ? 'A4 প্রিন্ট প্রিভিউ — F.M. রুফটপ গার্ডেন রিভারভিউ রেস্টুরেন্ট মেনু'
              : 'A4 Print Preview — Food Menu'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPrintPreview(false)}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {lang === 'bn' ? 'পেছনে যান' : 'Back'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#F26722] hover:bg-[#C9480B] text-white cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'প্রিন্ট করুন' : 'Print'}
            </button>
          </div>
        </div>

        <PrintReportLayout
          title={profile.restaurantNameEn}
          subtitle={`${profile.addressBn} · ${profile.phones.join(', ')}`}
          lang={lang}
          hospitalName={profile.restaurantNameBn}
          hospitalAddress={profile.addressBn}
          hospitalPhone={profile.phones[0] || settings?.phone || '01711-488340'}
          preparedBy={userAccount?.fullName}
          statementDate={getDhakaDateString()}
        >
          <div className="space-y-3 text-xs">
            <p className="text-[11px] font-semibold text-center text-slate-700 border-b border-slate-300 pb-1.5">
              {profile.cuisineSummaryLine} · {profile.tagline}
            </p>
            <table className="w-full text-left border-collapse border border-slate-500">
              <thead>
                <tr className="bg-slate-100 border-b-2 border-slate-900">
                  <th className="py-1.5 px-2 w-12 text-center border-r border-slate-400">Sl</th>
                  <th className="py-1.5 px-2 border-r border-slate-400">Item Name</th>
                  <th className="py-1.5 px-2 w-24 text-center border-r border-slate-400">Size / Ratio</th>
                  <th className="py-1.5 px-2 border-r border-slate-400">Details</th>
                  <th className="py-1.5 px-2 w-40 text-right">Price (BDT)</th>
                </tr>
              </thead>
              <tbody>
                {CATEGORY_ORDER.map((cat) => {
                  const catItems = profile.items.filter((i) => i.category === cat);
                  if (catItems.length === 0) return null;
                  return (
                    <Fragment key={`print-cat-${cat}`}>
                      <tr className="bg-slate-200 border-y border-slate-500">
                        <td colSpan={5} className="py-1 px-2 font-bold text-slate-900">
                          {CATEGORY_BN[cat]} — {cat} ({catItems.length})
                        </td>
                      </tr>
                      {catItems.map((item) => {
                        runningSl += 1;
                        return (
                          <tr key={item.id} className="border-b border-slate-300">
                            <td className="py-1 px-2 text-center tabular-nums border-r border-slate-300">
                              {runningSl}
                            </td>
                            <td className="py-1 px-2 font-bold border-r border-slate-300">{item.name}</td>
                            <td className="py-1 px-2 text-center border-r border-slate-300">
                              {item.portion || '-'}
                            </td>
                            <td className="py-1 px-2 border-r border-slate-300 text-[10.5px]">
                              {item.description || '-'}
                            </td>
                            <td className="py-1 px-2 text-right font-bold tabular-nums">
                              {item.priceText ? item.priceText : `${item.price}`}
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>

            <div className="grid grid-cols-2 gap-3 pt-1 text-[11px]">
              <div className="border border-slate-400 rounded p-2">
                <p className="font-bold text-slate-900 mb-1">বিশেষ আকর্ষণ</p>
                <ul className="list-disc list-inside space-y-0.5">
                  {profile.attractions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
              <div className="border border-slate-400 rounded p-2 space-y-1">
                <p className="font-bold text-slate-900">ঠিকানা ও বুকিং</p>
                <p>{profile.addressBn}</p>
                <p className="font-semibold tabular-nums">ফোন: {profile.phones.join(' | ')}</p>
                <p className="text-[10.5px] text-slate-600">{profile.eventBookingNote}</p>
                <p className="text-[10.5px] font-semibold pt-1">{profile.footerCredit}</p>
              </div>
            </div>
          </div>
        </PrintReportLayout>
      </div>
    );
  }

  const editorItemsFiltered =
    editorCatFilter === 'ALL'
      ? draft.items.map((item, rawIdx) => ({ item, rawIdx }))
      : draft.items
          .map((item, rawIdx) => ({ item, rawIdx }))
          .filter((row) => row.item.category === editorCatFilter);

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <section className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#4D1E08] via-[#8F2E07] to-[#C9480B] text-white shadow-md">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/30 text-xs font-bold text-[#FFF6DE]">
                <UtensilsCrossed className="w-3.5 h-3.5 text-[#FFE484]" />
                <span>{profile.restaurantNameEn}</span>
                {loadingRemote && <span className="opacity-75">· ...</span>}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug">
                {profile.restaurantNameBn}
              </h1>
              <p className="text-xs sm:text-sm font-semibold text-[#FFE484]">
                {profile.tagline} · {profile.cuisineSummaryLine}
              </p>
              <p className="text-sm font-bold text-white pt-0.5">{profile.welcomeHeadline}</p>
              <p className="text-xs sm:text-sm text-orange-50/95 leading-relaxed">
                {profile.welcomeDescription}
              </p>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyFullDetails}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-[#7A2B06] hover:bg-orange-50 text-xs font-bold shadow-xs cursor-pointer"
              >
                {copiedKey === 'full' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#F26722]" />
                )}
                {lang === 'bn' ? 'সব তথ্য কপি' : 'Copy Details'}
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#FFE484]" />
                {lang === 'bn' ? 'এক্সেল' : 'Excel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrintPreview(true);
                  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#FFE484]" />
                {lang === 'bn' ? 'প্রিন্ট (A4)' : 'Print (A4)'}
              </button>
              {(isSuperAdmin || demoMode) && (
                <button
                  type="button"
                  onClick={() => (editMode ? setEditMode(false) : startEdit('general'))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F7941D] hover:brightness-105 text-[#1F0A03] text-xs font-extrabold shadow-xs cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  {editMode
                    ? lang === 'bn'
                      ? 'এডিট বন্ধ করুন'
                      : 'Close Editor'
                    : lang === 'bn'
                    ? 'সব তথ্য এডিট করুন'
                    : 'Edit Info'}
                </button>
              )}
            </div>
          </div>

          {/* Quick Contact Bar */}
          <div className="pt-3 border-t border-white/20 flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#FFE484] font-semibold">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              {profile.addressBn}
            </span>
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              {profile.phones.map((ph, idx) => (
                <a
                  key={`${ph}-${idx}`}
                  href={`tel:${normalizeTel(ph)}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/25 hover:bg-black/35 border border-white/25 text-white font-bold tabular-nums"
                >
                  <Phone className="w-3 h-3 text-[#FFE484]" />
                  {ph}
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FULL EDITOR PANEL */}
      {editMode && (
        <section className="bg-white border-2 border-[#F26722]/60 rounded-2xl p-4 sm:p-5 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-[#5C1F05]">
                {lang === 'bn'
                  ? 'F.M. রুফটপ গার্ডেন রিভারভিউ রেস্টুরেন্ট — বিস্তারিত এডিটর'
                  : 'Edit Restaurant Info & Food Menu'}
              </h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? lang === 'bn'
                    ? 'সেভ করলে সকল কম্পিউটার ও মোবাইলে সাথে সাথে আপডেট হয়ে যাবে।'
                    : 'Saving updates records globally for all users.'
                  : lang === 'bn'
                  ? 'বিঃদ্রঃ: আপনি সুপার অ্যাডমিন নন—পরিবর্তনগুলো শুধুমাত্র এই ডিভাইসে সংরক্ষিত হবে।'
                  : 'Note: Changes save locally on this device unless saved by a Super Admin.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'ডিফল্টে ফিরুন' : 'Reset Default'}
              </button>
              <button
                type="button"
                onClick={() => setEditMode(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {saving
                  ? lang === 'bn'
                    ? 'সংরক্ষণ হচ্ছে...'
                    : 'Saving...'
                  : lang === 'bn'
                  ? 'সংরক্ষণ করুন'
                  : 'Save All Changes'}
              </button>
            </div>
          </div>

          {/* Editor Tabs */}
          <div className="inline-flex flex-wrap gap-1 p-1 bg-orange-50 rounded-xl border border-orange-200/70">
            {(
              [
                {
                  key: 'general',
                  label: lang === 'bn' ? 'সাধারণ তথ্য ও যোগাযোগ' : 'General & Contact',
                },
                {
                  key: 'menu',
                  label:
                    lang === 'bn'
                      ? `খাবারের মেনু (${draft.items.length}টি)`
                      : `Food Menu (${draft.items.length})`,
                },
                {
                  key: 'features',
                  label: lang === 'bn' ? 'আকর্ষণ ও বৈশিষ্ট্য' : 'Attractions & Highlights',
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setEditTab(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  editTab === tab.key
                    ? 'bg-[#F26722] text-white shadow-2xs'
                    : 'text-[#5C1F05] hover:bg-orange-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {editTab === 'general' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  রেস্টুরেন্টের নাম (বাংলা)
                </label>
                <input
                  type="text"
                  value={draft.restaurantNameBn}
                  onChange={(e) => setDraft({ ...draft, restaurantNameBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  রেস্টুরেন্টের নাম (ইংরেজি)
                </label>
                <input
                  type="text"
                  value={draft.restaurantNameEn}
                  onChange={(e) => setDraft({ ...draft, restaurantNameEn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ট্যাগলাইন</label>
                <input
                  type="text"
                  value={draft.tagline}
                  onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  খাবারের সংক্ষিপ্ত লাইন
                </label>
                <input
                  type="text"
                  value={draft.cuisineSummaryLine}
                  onChange={(e) => setDraft({ ...draft, cuisineSummaryLine: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  স্বাগতম শিরোনাম
                </label>
                <input
                  type="text"
                  value={draft.welcomeHeadline}
                  onChange={(e) => setDraft({ ...draft, welcomeHeadline: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  বিস্তারিত পরিচিতি
                </label>
                <textarea
                  rows={3}
                  value={draft.welcomeDescription}
                  onChange={(e) => setDraft({ ...draft, welcomeDescription: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  কমিউনিটি সেন্টার ও ইভেন্ট আয়োজন তথ্য
                </label>
                <input
                  type="text"
                  value={draft.eventBookingNote}
                  onChange={(e) => setDraft({ ...draft, eventBookingNote: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ঠিকানা (বাংলা)
                </label>
                <input
                  type="text"
                  value={draft.addressBn}
                  onChange={(e) => setDraft({ ...draft, addressBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ঠিকানা (ইংরেজি)
                </label>
                <input
                  type="text"
                  value={draft.addressEn}
                  onChange={(e) => setDraft({ ...draft, addressEn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {/* Editable Phones */}
              <div className="md:col-span-2 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  টেবিল বুকিং ও অর্ডার ফোন নম্বরসমূহ
                </label>
                <div className="flex flex-wrap gap-2">
                  {draft.phones.map((ph, idx) => (
                    <div
                      key={idx}
                      className="inline-flex items-center gap-1 border border-slate-300 rounded-lg px-2 py-1 bg-slate-50"
                    >
                      <input
                        type="text"
                        value={ph}
                        onChange={(e) => {
                          const next = [...draft.phones];
                          next[idx] = e.target.value;
                          setDraft({ ...draft, phones: next });
                        }}
                        className="w-36 bg-transparent text-xs font-semibold tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, phones: draft.phones.filter((_, i) => i !== idx) })
                        }
                        className="text-rose-600 hover:text-rose-800 cursor-pointer"
                        title="Remove phone"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="নতুন নম্বর যোগ করুন"
                      className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg w-40"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newPhone.trim()) return;
                        setDraft({ ...draft, phones: [...draft.phones, newPhone.trim()] });
                        setNewPhone('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Google Maps লেবেল
                </label>
                <input
                  type="text"
                  value={draft.mapsLabel}
                  onChange={(e) => setDraft({ ...draft, mapsLabel: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Google Maps লিংক (URL)
                </label>
                <input
                  type="url"
                  value={draft.mapsUrl}
                  onChange={(e) => setDraft({ ...draft, mapsUrl: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  বুকিং আহ্বান শিরোনাম
                </label>
                <input
                  type="text"
                  value={draft.bookingCtaTitle}
                  onChange={(e) => setDraft({ ...draft, bookingCtaTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ফুটার ক্রেডিট
                </label>
                <input
                  type="text"
                  value={draft.footerCredit}
                  onChange={(e) => setDraft({ ...draft, footerCredit: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  বুকিং আহ্বান বার্তা
                </label>
                <textarea
                  rows={2}
                  value={draft.bookingCtaText}
                  onChange={(e) => setDraft({ ...draft, bookingCtaText: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  সমাপনী বার্তা
                </label>
                <input
                  type="text"
                  value={draft.footerClosing}
                  onChange={(e) => setDraft({ ...draft, footerClosing: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {editTab === 'menu' && (
            <div className="space-y-4">
              {/* Add New Food Item */}
              <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    ক্যাটাগরি
                  </label>
                  <select
                    value={newItem.category}
                    onChange={(e) =>
                      setNewItem({ ...newItem, category: e.target.value as MenuCategory })
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORY_ORDER.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_BN[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    খাবারের নাম *
                  </label>
                  <input
                    type="text"
                    value={newItem.name}
                    onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                    placeholder="যেমন: BBQ Chicken"
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    সাইজ / অনুপাত
                  </label>
                  <input
                    type="text"
                    value={newItem.portion}
                    onChange={(e) => setNewItem({ ...newItem, portion: e.target.value })}
                    placeholder="1:1 / 1:3 / 4 Pcs"
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    দাম (টাকা)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newItem.price}
                    onChange={(e) => setNewItem({ ...newItem, price: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    বিবরণ / একাধিক দাম (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={newItem.description}
                    onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                    placeholder="উপকরণ বা নোট"
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  আইটেম যোগ করুন
                </button>
              </div>

              {/* Editor Category Filter */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-600">
                  মেনু ফিল্টার করে দ্রুত দাম বা নাম পরিবর্তন করুন:
                </p>
                <select
                  value={editorCatFilter}
                  onChange={(e) => setEditorCatFilter(e.target.value as 'ALL' | MenuCategory)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  <option value="ALL">সকল ক্যাটাগরি ({draft.items.length})</option>
                  {CATEGORY_ORDER.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_BN[c]} ({draft.items.filter((i) => i.category === c).length})
                    </option>
                  ))}
                </select>
              </div>

              {/* Editable Food Items Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-[520px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                      <th className="py-2 px-2 w-10 text-center">Sl</th>
                      <th className="py-2 px-2 w-36">ক্যাটাগরি</th>
                      <th className="py-2 px-2 w-48">খাবারের নাম</th>
                      <th className="py-2 px-2 w-24">সাইজ</th>
                      <th className="py-2 px-2">বিবরণ / উপকরণ</th>
                      <th className="py-2 px-2 w-20">দাম (৳)</th>
                      <th className="py-2 px-2 w-40">একাধিক দাম টেক্সট (ঐচ্ছিক)</th>
                      <th className="py-2 px-2 w-12 text-center">মুছুন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {editorItemsFiltered.map(({ item, rawIdx }, visibleIdx) => (
                      <tr key={item.id} className="hover:bg-orange-50/30">
                        <td className="py-1.5 px-2 text-center text-slate-500 tabular-nums">
                          {visibleIdx + 1}
                        </td>
                        <td className="py-1.5 px-1">
                          <select
                            value={item.category}
                            onChange={(e) => {
                              const next = [...draft.items];
                              next[rawIdx] = { ...item, category: e.target.value as MenuCategory };
                              setDraft({ ...draft, items: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white"
                          >
                            {CATEGORY_ORDER.map((c) => (
                              <option key={c} value={c}>
                                {CATEGORY_BN[c]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => {
                              const next = [...draft.items];
                              next[rawIdx] = { ...item, name: e.target.value };
                              setDraft({ ...draft, items: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded font-semibold"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="text"
                            value={item.portion}
                            onChange={(e) => {
                              const next = [...draft.items];
                              next[rawIdx] = { ...item, portion: e.target.value };
                              setDraft({ ...draft, items: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) => {
                              const next = [...draft.items];
                              next[rawIdx] = { ...item, description: e.target.value };
                              setDraft({ ...draft, items: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="number"
                            min="0"
                            value={item.price}
                            onChange={(e) => {
                              const next = [...draft.items];
                              next[rawIdx] = { ...item, price: Number(e.target.value) };
                              setDraft({ ...draft, items: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded font-bold tabular-nums"
                          />
                        </td>
                        <td className="py-1.5 px-1">
                          <input
                            type="text"
                            value={item.priceText || ''}
                            onChange={(e) => {
                              const next = [...draft.items];
                              next[rawIdx] = { ...item, priceText: e.target.value };
                              setDraft({ ...draft, items: next });
                            }}
                            placeholder='যেমন: 6": ৳270 | 8": ৳360'
                            className="w-full px-1.5 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item)}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            title="Delete item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {editTab === 'features' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Attractions */}
              <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="text-xs font-bold text-[#5C1F05]">আমাদের বিশেষ আকর্ষণ</h4>
                <div className="space-y-1.5">
                  {draft.attractions.map((att, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={att}
                        onChange={(e) => {
                          const next = [...draft.attractions];
                          next[idx] = e.target.value;
                          setDraft({ ...draft, attractions: next });
                        }}
                        className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            attractions: draft.attractions.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={newAttraction}
                    onChange={(e) => setNewAttraction(e.target.value)}
                    placeholder="নতুন আকর্ষণ যোগ করুন..."
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newAttraction.trim()) return;
                      setDraft({
                        ...draft,
                        attractions: [...draft.attractions, newAttraction.trim()],
                      });
                      setNewAttraction('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                  >
                    + যোগ
                  </button>
                </div>
              </div>

              {/* Cuisine Highlights & Ideal For */}
              <div className="space-y-4">
                <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <h4 className="text-xs font-bold text-[#5C1F05]">আমাদের খাবারের আয়োজন</h4>
                  <div className="space-y-1.5">
                    {draft.cuisineHighlights.map((c, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={c}
                          onChange={(e) => {
                            const next = [...draft.cuisineHighlights];
                            next[idx] = e.target.value;
                            setDraft({ ...draft, cuisineHighlights: next });
                          }}
                          className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              cuisineHighlights: draft.cuisineHighlights.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newCuisine}
                      onChange={(e) => setNewCuisine(e.target.value)}
                      placeholder="নতুন খাবারের ধরন যোগ করুন..."
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newCuisine.trim()) return;
                        setDraft({
                          ...draft,
                          cuisineHighlights: [...draft.cuisineHighlights, newCuisine.trim()],
                        });
                        setNewCuisine('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                    >
                      + যোগ
                    </button>
                  </div>
                </div>

                <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <h4 className="text-xs font-bold text-[#5C1F05]">যাদের জন্য উপযুক্ত</h4>
                  <div className="space-y-1.5">
                    {draft.idealFor.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={item}
                          onChange={(e) => {
                            const next = [...draft.idealFor];
                            next[idx] = e.target.value;
                            setDraft({ ...draft, idealFor: next });
                          }}
                          className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              idealFor: draft.idealFor.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newIdealFor}
                      onChange={(e) => setNewIdealFor(e.target.value)}
                      placeholder="নতুন লাইন যোগ করুন..."
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newIdealFor.trim()) return;
                        setDraft({ ...draft, idealFor: [...draft.idealFor, newIdealFor.trim()] });
                        setNewIdealFor('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                    >
                      + যোগ
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-orange-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'মোট খাবারের আইটেম' : 'Total Menu Items'}
          </p>
          <p className="text-xl font-extrabold text-[#5C1F05] tabular-nums">{stats.totalItems}</p>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'মোট ক্যাটাগরি' : 'Categories'}
          </p>
          <p className="text-xl font-extrabold text-[#9A3406] tabular-nums">
            {stats.totalCategories}
          </p>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'সেট মেনু ও কম্বো' : 'Combos & Sets'}
          </p>
          <p className="text-xl font-extrabold text-emerald-800 tabular-nums">
            {stats.comboCount}
          </p>
        </div>
        <div className="bg-white border border-sky-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'bn' ? 'মূল্যের সীমা' : 'Price Range'}
          </p>
          <p className="text-base font-extrabold text-sky-900 tabular-nums mt-0.5">
            ৳{stats.minPrice} – ৳{stats.maxPrice}
          </p>
        </div>
      </section>

      {/* Highlights: Attractions, Cuisine & Ideal For */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-orange-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#5C1F05] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#F26722]" />
              {lang === 'bn' ? 'আমাদের বিশেষ আকর্ষণ' : 'Special Attractions'}
            </h3>
            {(isSuperAdmin || demoMode) && (
              <button
                type="button"
                onClick={() => startEdit('features')}
                className="text-xs font-semibold text-[#C9480B] hover:underline cursor-pointer"
              >
                {lang === 'bn' ? 'এডিট' : 'Edit'}
              </button>
            )}
          </div>
          <ul className="space-y-2">
            {profile.attractions.map((att, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 px-3 py-2 rounded-xl bg-orange-50/60 border border-orange-100 text-xs sm:text-sm font-medium text-slate-800"
              >
                <CheckCircle2 className="w-4 h-4 text-[#F26722] shrink-0 mt-0.5" />
                <span>{att}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-4 bg-white border border-orange-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#5C1F05] flex items-center gap-2">
              <Coffee className="w-4 h-4 text-[#F26722]" />
              {lang === 'bn' ? 'আমাদের খাবারের আয়োজন' : 'Cuisine Lineup'}
            </h3>
            {(isSuperAdmin || demoMode) && (
              <button
                type="button"
                onClick={() => startEdit('features')}
                className="text-xs font-semibold text-[#C9480B] hover:underline cursor-pointer"
              >
                {lang === 'bn' ? 'এডিট' : 'Edit'}
              </button>
            )}
          </div>
          <ul className="space-y-1.5">
            {profile.cuisineHighlights.map((c, idx) => (
              <li
                key={idx}
                className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-800"
              >
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{c}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-3 bg-white border border-orange-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
          <h3 className="text-sm font-bold text-[#5C1F05] flex items-center gap-2">
            <Heart className="w-4 h-4 text-[#F26722]" />
            {lang === 'bn' ? 'যাদের জন্য উপযুক্ত' : 'Ideal For'}
          </h3>
          <ul className="space-y-2">
            {profile.idealFor.map((item, idx) => (
              <li
                key={idx}
                className="px-3 py-2 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs sm:text-sm font-semibold text-[#5C1F05]"
              >
                {item}
              </li>
            ))}
          </ul>
          <p className="text-[11.5px] text-slate-600 pt-1 leading-relaxed">
            {profile.eventBookingNote}
          </p>
        </div>
      </section>

      {/* COMPLETE SEARCHABLE FOOD MENU */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="p-4 border-b border-orange-100 bg-orange-50/40 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#5C1F05] flex items-center gap-2">
                <UtensilsCrossed className="w-4 h-4 text-[#F26722]" />
                {profile.restaurantNameBn} —{' '}
                {lang === 'bn' ? 'সম্পূর্ণ খাবারের মেনু ও মূল্য তালিকা' : 'Complete Food Menu'}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {profile.addressBn} · {profile.phones.join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={
                    lang === 'bn' ? 'খাবারের নাম বা দাম খুঁজুন...' : 'Search item or price...'
                  }
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-52"
                />
              </div>
              {(isSuperAdmin || demoMode) && (
                <button
                  type="button"
                  onClick={() => startEdit('menu')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-[#9A3406] text-xs font-bold cursor-pointer"
                >
                  <Edit2 className="w-3 h-3" />
                  {lang === 'bn' ? 'মেনু এডিট' : 'Edit Menu'}
                </button>
              )}
            </div>
          </div>

          {/* Category Filter Chips */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                categoryFilter === 'ALL'
                  ? 'bg-[#F26722] text-white border-[#F26722]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-50'
              }`}
            >
              {lang === 'bn' ? `সব (${profile.items.length})` : `All (${profile.items.length})`}
            </button>
            {CATEGORY_ORDER.map((cat) => {
              const count = profile.items.filter((i) => i.category === cat).length;
              if (count === 0) return null;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-[#F26722] text-white border-[#F26722]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-50'
                  }`}
                >
                  {lang === 'bn' ? CATEGORY_BN[cat] : cat} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2.5 px-4 w-14 text-center font-bold">
                  {lang === 'bn' ? 'ক্রমিক' : 'Sl'}
                </th>
                <th className="py-2.5 px-4 font-bold">
                  {lang === 'bn' ? 'খাবারের নাম' : 'Item Name'}
                </th>
                <th className="py-2.5 px-4 w-32 font-bold">
                  {lang === 'bn' ? 'সাইজ / অনুপাত' : 'Portion'}
                </th>
                <th className="py-2.5 px-4 font-bold">
                  {lang === 'bn' ? 'বিবরণ / উপকরণ' : 'Details'}
                </th>
                <th className="py-2.5 px-4 w-48 text-right font-bold">
                  {lang === 'bn' ? 'মূল্য (টাকা)' : 'Price (BDT)'}
                </th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                let serial = 0;
                if (groupedItems.length === 0) {
                  return (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                        {lang === 'bn' ? 'কোনো খাবার পাওয়া যায়নি।' : 'No items matched your search.'}
                      </td>
                    </tr>
                  );
                }
                return groupedItems.map((group) => (
                  <Fragment key={`grp-${group.category}`}>
                    <tr className="bg-gradient-to-r from-[#FFF0D4] to-[#FFF8EB] border-y border-amber-300/80">
                      <td
                        colSpan={5}
                        className="py-2 px-4 text-xs font-extrabold tracking-wide text-[#5C1F05]"
                      >
                        {CATEGORY_BN[group.category]} · {group.category} ({group.items.length})
                      </td>
                    </tr>
                    {group.items.map((item) => {
                      serial += 1;
                      return (
                        <tr key={item.id} className="border-b border-slate-100 hover:bg-orange-50/35">
                          <td className="py-2.5 px-4 text-center text-xs text-slate-500 tabular-nums">
                            {serial}
                          </td>
                          <td className="py-2.5 px-4 font-bold text-[#5C1F05]">
                            {item.name}
                          </td>
                          <td className="py-2.5 px-4">
                            {item.portion ? (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${CATEGORY_BADGE[item.category]}`}
                              >
                                {item.portion}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600">
                            {item.description || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-extrabold text-[#C9480B] tabular-nums text-xs sm:text-sm">
                            {item.priceText ? item.priceText : formatBDT(item.price)}
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ));
              })()}
            </tbody>
          </table>
        </div>
      </section>

      {/* Atmosphere Highlights */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {profile.atmosphereHighlights.map((card) => (
          <div
            key={card.id}
            className="bg-white border border-orange-200/80 rounded-2xl p-4 shadow-2xs space-y-1.5"
          >
            <h4 className="text-sm font-bold text-[#5C1F05]">{card.title}</h4>
            <p className="text-xs text-slate-600 leading-relaxed">{card.description}</p>
          </div>
        ))}
      </section>

      {/* ADDRESS, BOOKING & GOOGLE MAPS */}
      <section className="bg-white border border-orange-200 rounded-2xl p-5 shadow-2xs grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-7 space-y-2">
          <h3 className="text-sm font-bold text-[#5C1F05] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#F26722]" />
            {lang === 'bn' ? 'ঠিকানা ও টেবিল বুকিং' : 'Address & Reservation'}
          </h3>
          <p className="text-sm font-semibold text-slate-900">{profile.addressBn}</p>
          <p className="text-xs text-slate-600">{profile.addressEn}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {profile.phones.map((ph, idx) => (
              <div
                key={idx}
                className="inline-flex items-center rounded-xl border border-orange-200 bg-orange-50/60 overflow-hidden"
              >
                <a
                  href={`tel:${normalizeTel(ph)}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#7A2B06] tabular-nums hover:bg-orange-100"
                >
                  <Phone className="w-3.5 h-3.5 text-[#F26722]" />
                  {ph}
                </a>
                <button
                  type="button"
                  onClick={() =>
                    copyText(ph, `ph-${idx}`, lang === 'bn' ? `${ph} কপি হয়েছে` : `Copied ${ph}`)
                  }
                  className="px-2 py-1.5 border-l border-orange-200 text-slate-500 hover:text-[#C9480B] cursor-pointer"
                  title="Copy number"
                >
                  {copiedKey === `ph-${idx}` ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
          {profile.mapsUrl && (
            <div className="pt-1">
              <a
                href={profile.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold"
              >
                <MapPin className="w-3.5 h-3.5" />
                {profile.mapsLabel}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl bg-gradient-to-br from-[#FFF4E5] to-[#FFF0E6] border border-orange-200 p-4 space-y-1.5 text-center">
          <h4 className="text-base font-extrabold text-[#5C1F05]">{profile.bookingCtaTitle}</h4>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            {profile.bookingCtaText}
          </p>
          <p className="text-xs font-bold text-[#9A3406] pt-1">{profile.footerClosing}</p>
          <p className="text-[11px] font-semibold text-slate-500">{profile.footerCredit}</p>
        </div>
      </section>

      {/* Table & Event Booking Register */}
      <FmBookingPanel
        venueKey="fm_restaurant"
        titleBn="টেবিল ও প্রাইভেট ইভেন্ট বুকিং রেজিস্টার"
        titleEn="Table & Event Booking Register"
        unitLabelBn="টেবিল / ইভেন্ট ধরন"
        unitPlaceholderBn="যেমন: টেবিল ৪ / জন্মদিন"
        onToast={onToast}
      />
    </div>
  );
}

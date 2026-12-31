import { Language, PageKey } from '../types/hospital';

export interface TranslationPack {
  hospitalName: string;
  softwareTitle: string;
  hospitalAddress: string;
  login: {
    subtitle: string;
    emailLabel: string;
    passwordLabel: string;
    signInBtn: string;
    orDivider: string;
    googleSignInBtn: string;
    authorizedOnlyNote: string;
    noPublicRegNote: string;
    emailAuthSetupTitle: string;
    emailAuthSetupDesc: string;
    unauthorizedAccount: string;
    inactiveAccount: string;
    emailUnverified: string;
    resendVerificationBtn: string;
    verificationResent: string;
    signingIn: string;
  };
  nav: Record<PageKey, string>;
  navGroups: {
    overview: string;
    operations: string;
    diagnostics: string;
    referralsBilling: string;
    accounting: string;
    administration: string;
  };
  common: {
    search: string;
    addNew: string;
    save: string;
    update: string;
    cancel: string;
    edit: string;
    archive: string;
    deactivate: string;
    activate: string;
    actions: string;
    status: string;
    active: string;
    inactive: string;
    date: string;
    time: string;
    notes: string;
    remarks: string;
    all: string;
    filter: string;
    reset: string;
    exportExcel: string;
    printPdf: string;
    loading: string;
    noRecords: string;
    confirmAction: string;
    yes: string;
    no: string;
    signOut: string;
    total: string;
    grandTotal: string;
    month: string;
    year: string;
    startDate: string;
    endDate: string;
    preparedBy: string;
    inChargeName: string;
    inChargeSignature: string;
    requiredField: string;
    invalidPhone: string;
    invalidAmount: string;
    discountExceedsPrice: string;
    savedSuccess: string;
    updatedSuccess: string;
    archivedSuccess: string;
    errorOccurred: string;
    demoBanner: string;
    exitDemo: string;
    enterDemo: string;
  };
  dashboard: {
    title: string;
    subtitle: string;
    totalAppointments: string;
    actualAttendance: string;
    absentPatients: string;
    pendingDeliveries: string;
    completedDeliveries: string;
    reportEntries: string;
    todayReferrals: string;
    todayCalls: string;
    ultrasoundCount: string;
    ecgCount: string;
    otRecords: string;
    dailySummary: string;
    monthlySummary: string;
    recentActivities: string;
    quickActions: string;
    newAppointment: string;
    deliverReport: string;
    logCall: string;
    registerPatient: string;
  };
  statuses: {
    Booked: string;
    Confirmed: string;
    Cancelled: string;
    Completed: string;
    Waiting: string;
    Present: string;
    Absent: string;
    Pending: string;
    Delivered: string;
    Received: string;
    Open: string;
    'Pending Follow-Up': string;
    Resolved: string;
    Closed: string;
    'Not Submitted': string;
    Submitted: string;
    Verified: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationPack> = {
  bn: {
    hospitalName: 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সেন্টার',
    softwareTitle: 'এলবি হাসপাতাল রিপোর্ট ডেলিভারি ও কাউন্টার ম্যানেজমেন্ট সিস্টেম',
    hospitalAddress: 'FM টাওয়ার। নওয়াপাড়া। অভয়নগর। যশোর।',
    login: {
      subtitle: 'শুধুমাত্র অনুমোদিত হাসপাতাল কাউন্টার কর্মী এবং অ্যাডমিনের জন্য সুরক্ষিত প্রবেশাধিকার',
      emailLabel: 'ইমেইল ঠিকানা',
      passwordLabel: 'পাসওয়ার্ড',
      signInBtn: 'লগইন করুন',
      orDivider: 'অথবা',
      googleSignInBtn: 'Google অ্যাকাউন্ট দিয়ে সাইন-ইন করুন',
      authorizedOnlyNote: 'নতুন ব্যবহারকারী নিবন্ধন বন্ধ রয়েছে। অনুগ্রহ করে সুপার অ্যাডমিনের কাছ থেকে অ্যাকাউন্ট সংগ্রহ করুন।',
      noPublicRegNote: 'পাবলিক রেজিস্ট্রেশন অনুমোদিত নয়',
      emailAuthSetupTitle: 'ইমেইল/পাসওয়ার্ড সাইন-ইন সক্রিয়করণ তথ্য',
      emailAuthSetupDesc: 'Supabase Dashboard > Authentication > Providers থেকে Email চালু করুন, অথবা অনুমোদিত Google অ্যাকাউন্ট ব্যবহার করুন।',
      unauthorizedAccount: 'এই অ্যাকাউন্টটি সিস্টেমে অনুমোদিত নয়। সুপার অ্যাডমিনের সাথে যোগাযোগ করুন।',
      inactiveAccount: 'আপনার অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে। সুপার অ্যাডমিনের সাথে যোগাযোগ করুন।',
      emailUnverified: 'লগইন করার আগে আপনার ইমেইল ঠিকানা যাচাই করতে হবে। ইনবক্স বা স্প্যাম ফোল্ডারে পাঠানো ভেরিফিকেশন লিংকে ক্লিক করুন।',
      resendVerificationBtn: 'ভেরিফিকেশন ইমেইল পুনরায় পাঠান',
      verificationResent: 'ভেরিফিকেশন ইমেইল পাঠানো হয়েছে। অনুগ্রহ করে ইনবক্স যাচাই করে আবার লগইন করুন।',
      signingIn: 'যাচাই করা হচ্ছে...',
    },
    nav: {
      dashboard: 'মূল ড্যাশবোর্ড',
      doctors: 'ডাক্তার ব্যবস্থাপনা',
      staff: 'স্টাফ ব্যবস্থাপনা',
      marketing: 'মার্কেটিং কর্মী',
      patients: 'রোগী নিবন্ধন ও তথ্য',
      appointments: 'ডাক্তার সিরিয়াল ও অ্যাপয়েন্টমেন্ট',
      serial_summary: 'সিরিয়াল ও রেফারেল সামারি',
      report_entry: 'রিপোর্ট এন্ট্রি রেজিস্টার',
      report_delivery: 'রিপোর্ট ডেলিভারি কাউন্টার',
      phone_calls: 'ফোন কল রেজিস্টার',
      referrals: 'রেফারেল ব্যবস্থাপনা',
      rp_register: 'আরপি (RP) রেজিস্টার',
      test_prices: 'টেস্ট ও মূল্য তালিকা',
      ot_management: 'অপারেশন থিয়েটার (OT)',
      ultrasound_accounts: 'আল্ট্রাসাউন্ড মাসিক হিসাব',
      ecg_accounts: 'ইসিজি (ECG) মাসিক হিসাব',
      reports_center: 'সেন্ট্রাল রিপোর্টস সেন্টার',
      users: 'ব্যবহারকারী ব্যবস্থাপনা',
      permissions: 'মডিউল অনুমতি নিয়ন্ত্রণ',
      audit_logs: 'অডিট লগ',
      settings: 'সফটওয়্যার সেটিংস ও ব্যাকআপ',
      important_links: 'গুরুত্বপূর্ণ লিংক',
      fm_hotel: 'FM আবাসিক হোটেল',
      fm_restaurant: 'F.M. রুফটপ গার্ডেন রিভারভিউ রেস্টুরেন্ট',
      fm_convention: 'F.M. কমিউনিটি ও কনভেনশন সেন্টার',
    },
    navGroups: {
      overview: 'সংক্ষিপ্ত চিত্র',
      operations: 'প্রতিদিনের কাজ',
      diagnostics: 'রোগী, ডাক্তার ও সেবা',
      referralsBilling: 'রেফারেল, টেস্ট ও ওটি',
      accounting: 'হিসাব ও লিংক',
      administration: 'প্রশাসন ও নিরাপত্তা',
    },
    common: {
      search: 'অনুসন্ধান করুন...',
      addNew: 'নতুন যোগ করুন',
      save: 'সংরক্ষণ করুন',
      update: 'আপডেট করুন',
      cancel: 'বাতিল',
      edit: 'সম্পাদনা',
      archive: 'আর্কাইভ করুন',
      deactivate: 'নিষ্ক্রিয় করুন',
      activate: 'সক্রিয় করুন',
      actions: 'কার্যক্রম',
      status: 'অবস্থা',
      active: 'সক্রিয়',
      inactive: 'নিষ্ক্রিয়',
      date: 'তারিখ',
      time: 'সময়',
      notes: 'নোট',
      remarks: 'মন্তব্য',
      all: 'সকল',
      filter: 'ফিল্টার',
      reset: 'রিসেট',
      exportExcel: 'এক্সেল ডাউনলোড',
      printPdf: 'প্রিন্ট / PDF (A4)',
      loading: 'তথ্য লোড হচ্ছে...',
      noRecords: 'কোনো তথ্য পাওয়া যায়নি',
      confirmAction: 'নিশ্চিত করুন',
      yes: 'হ্যাঁ',
      no: 'না',
      signOut: 'লগ আউট',
      total: 'মোট',
      grandTotal: 'সর্বমোট',
      month: 'মাস',
      year: 'বছর',
      startDate: 'শুরুর তারিখ',
      endDate: 'শেষ তারিখ',
      preparedBy: 'প্রস্তুতকারক',
      inChargeName: 'ইন-চার্জের নাম',
      inChargeSignature: 'ইন-চার্জের স্বাক্ষর',
      requiredField: 'এই ঘরটি পূরণ করা আবশ্যক',
      invalidPhone: 'সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)',
      invalidAmount: 'সঠিক অঙ্ক লিখুন (ঋণাত্মক সংখ্যা গ্রহণযোগ্য নয়)',
      discountExceedsPrice: 'ডিসকাউন্ট মূল মূল্যের চেয়ে বেশি হতে পারবে না',
      savedSuccess: 'তথ্য সফলভাবে সংরক্ষিত হয়েছে',
      updatedSuccess: 'তথ্য সফলভাবে আপডেট হয়েছে',
      archivedSuccess: 'রেকর্ডটি আর্কাইভ করা হয়েছে',
      errorOccurred: 'একটি ত্রুটি ঘটেছে',
      demoBanner: 'ডেমো মোড চালু আছে — বাস্তব হাসপাতালের তথ্য আলাদা ও সুরক্ষিত রয়েছে',
      exitDemo: 'ডেমো মোড বন্ধ করুন',
      enterDemo: 'ডেমো স্যান্ডবক্স দেখুন',
    },
    dashboard: {
      title: 'মূল ড্যাশবোর্ড',
      subtitle: 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সেন্টার',
      totalAppointments: 'আজকের মোট অ্যাপয়েন্টমেন্ট',
      actualAttendance: 'আজকের প্রকৃত উপস্থিত রোগী',
      absentPatients: 'আজকের অনুপস্থিত রোগী',
      pendingDeliveries: 'অপেক্ষমান রিপোর্ট ডেলিভারি',
      completedDeliveries: 'সম্পন্ন রিপোর্ট ডেলিভারি',
      reportEntries: 'আজকের রিপোর্ট এন্ট্রি',
      todayReferrals: 'আজকের রেফারেল',
      todayCalls: 'আজকের ফোন কল',
      ultrasoundCount: 'আজকের আল্ট্রাসাউন্ড সংখ্যা',
      ecgCount: 'আজকের ইসিজি সংখ্যা',
      otRecords: 'আজকের ওটি (OT) রেকর্ড',
      dailySummary: 'নির্বাচিত দিনের সারসংক্ষেপ',
      monthlySummary: 'চলতি মাসের সারসংক্ষেপ',
      recentActivities: 'সাম্প্রতিক কার্যক্রম',
      quickActions: 'দ্রুত কার্যক্রম',
      newAppointment: 'নতুন সিরিয়াল বুকিং',
      deliverReport: 'রিপোর্ট ডেলিভারি',
      logCall: 'কল লগ এন্ট্রি',
      registerPatient: 'নতুন রোগী নিবন্ধন',
    },
    statuses: {
      Booked: 'বুকড',
      Confirmed: 'নিশ্চিত',
      Cancelled: 'বাতিল',
      Completed: 'সম্পন্ন',
      Waiting: 'অপেক্ষমাণ',
      Present: 'উপস্থিত',
      Absent: 'অনুপস্থিত',
      Pending: 'অপেক্ষমাণ',
      Delivered: 'ডেলিভারি সম্পন্ন',
      Received: 'গৃহীত',
      Open: 'খোলা',
      'Pending Follow-Up': 'ফলো-আপ বাকি',
      Resolved: 'সমাধানকৃত',
      Closed: 'বন্ধ',
      'Not Submitted': 'জমা হয়নি',
      Submitted: 'জমা হয়েছে',
      Verified: 'যাচাইকৃত',
    },
  },
  en: {
    hospitalName: 'LB HOSPITAL & DIAGNOSTIC CENTER',
    softwareTitle: 'LB Hospital Report Delivery & Counter Management System',
    hospitalAddress: 'FM Tower, Noapara, Abhaynagar, Jashore.',
    login: {
      subtitle: 'Authorized Hospital Counter & Administration Access Only',
      emailLabel: 'Email Address',
      passwordLabel: 'Password',
      signInBtn: 'Sign In',
      orDivider: 'OR',
      googleSignInBtn: 'Sign in with Google',
      authorizedOnlyNote: 'Public registration is disabled. Contact the Super Admin to provision your staff account.',
      noPublicRegNote: 'No Public Self-Registration',
      emailAuthSetupTitle: 'Email/Password Sign-In Configuration',
      emailAuthSetupDesc: 'Enable Email in Supabase Dashboard > Authentication > Providers, or sign in with an authorized Google account.',
      unauthorizedAccount: 'This account is not authorized in the hospital directory. Contact the Super Admin.',
      inactiveAccount: 'Your account has been deactivated. Contact the Super Admin.',
      emailUnverified: 'Please verify your email address before signing in. Open the verification link sent to your inbox or spam folder.',
      resendVerificationBtn: 'Resend Verification Email',
      verificationResent: 'Verification email sent. Please verify your inbox link and sign in again.',
      signingIn: 'Authenticating...',
    },
    nav: {
      dashboard: 'Main Dashboard',
      doctors: 'Doctor Management',
      staff: 'Staff Management',
      marketing: 'Marketing Personnel',
      patients: 'Patient Registry',
      appointments: 'Appointments & Serial',
      serial_summary: 'Serial & Source Summary',
      report_entry: 'Report Entry Register',
      report_delivery: 'Report Delivery Counter',
      phone_calls: 'Phone Call Register',
      referrals: 'Referral Management',
      rp_register: 'RP Register',
      test_prices: 'Test & Price List',
      ot_management: 'OT Management',
      ultrasound_accounts: 'Ultrasound Accounts',
      ecg_accounts: 'ECG Accounts',
      reports_center: 'Reports Center',
      users: 'User Management',
      permissions: 'Permissions',
      audit_logs: 'Audit Logs',
      settings: 'Settings & Backup',
      important_links: 'Important Links',
      fm_hotel: 'FM Residential Hotel',
      fm_restaurant: 'F.M. Rooftop Restaurant',
      fm_convention: 'F.M. Convention Center',
    },
    navGroups: {
      overview: 'Overview',
      operations: 'Daily Counter Work',
      diagnostics: 'Patients, Doctors & Services',
      referralsBilling: 'Referrals, Tests & OT',
      accounting: 'Accounts & Links',
      administration: 'Security & Settings',
    },
    common: {
      search: 'Search records...',
      addNew: 'Add New',
      save: 'Save Record',
      update: 'Update Record',
      cancel: 'Cancel',
      edit: 'Edit',
      archive: 'Archive',
      deactivate: 'Deactivate',
      activate: 'Activate',
      actions: 'Actions',
      status: 'Status',
      active: 'Active',
      inactive: 'Inactive',
      date: 'Date',
      time: 'Time',
      notes: 'Notes',
      remarks: 'Remarks',
      all: 'All',
      filter: 'Filter',
      reset: 'Reset',
      exportExcel: 'Export Excel',
      printPdf: 'Print / PDF (A4)',
      loading: 'Loading records...',
      noRecords: 'No matching records found',
      confirmAction: 'Confirm',
      yes: 'Yes',
      no: 'No',
      signOut: 'Sign Out',
      total: 'Total',
      grandTotal: 'Grand Total',
      month: 'Month',
      year: 'Year',
      startDate: 'Start Date',
      endDate: 'End Date',
      preparedBy: 'Prepared By',
      inChargeName: 'In-charge Name',
      inChargeSignature: 'In-charge Signature',
      requiredField: 'This field is required',
      invalidPhone: 'Enter a valid mobile number (e.g. 017XXXXXXXX)',
      invalidAmount: 'Enter a valid non-negative amount',
      discountExceedsPrice: 'Discount cannot exceed original amount',
      savedSuccess: 'Record saved successfully',
      updatedSuccess: 'Record updated successfully',
      archivedSuccess: 'Record archived successfully',
      errorOccurred: 'An error occurred',
      demoBanner: 'Demo Sandbox Active — Real Hospital Records Remain Isolated',
      exitDemo: 'Exit Demo Mode',
      enterDemo: 'Open Demo Sandbox',
    },
    dashboard: {
      title: 'Main Dashboard',
      subtitle: 'LB Hospital & Diagnostic Center',
      totalAppointments: "Today's Total Appointments",
      actualAttendance: "Today's Actual Attendance",
      absentPatients: "Today's Absent Patients",
      pendingDeliveries: 'Pending Report Deliveries',
      completedDeliveries: 'Completed Report Deliveries',
      reportEntries: "Today's Report Entries",
      todayReferrals: "Today's Referrals",
      todayCalls: "Today's Phone Calls",
      ultrasoundCount: "Today's Ultrasound Count",
      ecgCount: "Today's ECG Count",
      otRecords: "Today's OT Records",
      dailySummary: 'Selected Date Summary',
      monthlySummary: 'Current Month Summary',
      recentActivities: 'Recent Activities',
      quickActions: 'Quick Actions',
      newAppointment: 'New Serial Booking',
      deliverReport: 'Deliver Report',
      logCall: 'Log Phone Call',
      registerPatient: 'Register Patient',
    },
    statuses: {
      Booked: 'Booked',
      Confirmed: 'Confirmed',
      Cancelled: 'Cancelled',
      Completed: 'Completed',
      Waiting: 'Waiting',
      Present: 'Present',
      Absent: 'Absent',
      Pending: 'Pending',
      Delivered: 'Delivered',
      Received: 'Received',
      Open: 'Open',
      'Pending Follow-Up': 'Pending Follow-Up',
      Resolved: 'Resolved',
      Closed: 'Closed',
      'Not Submitted': 'Not Submitted',
      Submitted: 'Submitted',
      Verified: 'Verified',
    },
  },
};

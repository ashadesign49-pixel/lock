import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  writeBatch
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  db,
  auth,
  initAuth,
  googleSignIn,
  logout,
  getAccessToken,
  handleFirestoreError,
  OperationType
} from './firebase';
import {
  uploadBackupToDrive,
  listDriveBackups,
  downloadDriveBackup
} from './drive';
import {
  Customer,
  Machine,
  Entry,
  TrashItem,
  Settings,
  StitchCareDB,
  DriveBackupFile
} from './types';

const DBKEY = 'stitchcare_embroidery_manager_v2';

const isoToday = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const esc = (s: any) =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

const addDays = (d: string, n: number | string) => {
  if (!d || !n) return '';
  const x = new Date(d + 'T12:00:00');
  x.setDate(x.getDate() + Number(n));
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const remaining = (expiryDate: string) => {
  if (!expiryDate) return 0;
  return Math.ceil(
    (new Date(expiryDate + 'T00:00:00').getTime() - new Date(isoToday() + 'T00:00:00').getTime()) / 86400000
  );
};

// Bengali Translations & Patterns
const BN: Record<string, string> = {
  "Selected PDF": "নির্বাচিত PDF",
  "Password": "পাসওয়ার্ড",
  "Dashboard": "ড্যাশবোর্ড",
  "Expiring soon": "শিগগিরই মেয়াদ শেষ",
  "Machine Password": "মেশিন পাসওয়ার্ড",
  "Enter machine password": "মেশিন পাসওয়ার্ড লিখুন",
  "Active machines": "সক্রিয় মেশিন",
  "Entry": "এন্ট্রি",
  "Customers": "কাস্টমার",
  "Machines": "মেশিন",
  "Settings": "সেটিংস",
  "Active renewals": "সক্রিয় রিনিউয়াল",
  "Due within 7 days": "৭ দিন বাকি আছে",
  "Expired": "মেয়াদ শেষ",
  "Send a reminder": "রিমাইন্ডার পাঠান",
  "Renewal pending": "রিনিউয়াল বাকি",
  "Needs attention": "জরুরি তালিকা",
  "All reports": "সব রিপোর্ট",
  "Expiry outlook": "মেয়াদের চিত্র",
  "Recent renewals": "সাম্প্রতিক রিনিউয়াল",
  "New entry": "নতুন এন্ট্রি",
  "Add customer": "নতুন কাস্টমার যোগ করুন",
  "Customer Name *": "কাস্টমারের নাম *",
  "Mobile Number *": "মোবাইল নম্বর *",
  "Address": "ঠিকানা",
  "Save Customer": "কাস্টমার সেভ করুন",
  "Clear": "খালি করুন",
  "Customer Directory": "কাস্টমার তালিকা",
  "Search by name, mobile or address": "নাম, মোবাইল বা ঠিকানা দিয়ে খুঁজুন",
  "Customer ID": "কাস্টমার আইডি",
  "Customer": "কাস্টমার",
  "Name": "নাম",
  "Mobile": "মোবাইল",
  "Machine": "মেশিন",
  "Active / Expired": "সক্রিয় / মেয়াদ শেষ",
  "Action": "অ্যাকশন",
  "Customer Details": "কাস্টমারের বিবরণ",
  "Customer PDF": "কাস্টমার PDF",
  "Close": "বন্ধ করুন",
  "Add machine": "নতুন মেশিন যোগ করুন",
  "Select customer *": "কাস্টমার নির্বাচন করুন *",
  "Select customer": "কাস্টমার নির্বাচন করুন",
  "Machine No *": "মেশিন নম্বর *",
  "Machine Model *": "মেশিন মডেল *",
  "Main Board ID *": "মেইন বোর্ড আইডি *",
  "Save Machine": "মেশিন সেভ করুন",
  "Machine list": "মেশিনের তালিকা",
  "All customers": "সব কাস্টমার",
  "Machine number": "মেশিন নম্বর",
  "Model": "মডেল",
  "Expires": "মেয়াদ শেষ হবে",
  "Main Board ID": "মেইন বোর্ড আইডি",
  "New renewal entry": "নতুন রিনিউয়াল এন্ট্রি",
  "Customer Select *": "কাস্টমার নির্বাচন *",
  "Machine Select *": "মেশিন নির্বাচন *",
  "Select a customer first": "আগে কাস্টমার নির্বাচন করুন",
  "Select machine": "মেশিন নির্বাচন করুন",
  "Machine No": "মেশিন নম্বর",
  "Machine Model": "মেশিন মডেল",
  "New machine password *": "নতুন মেশিন পাসওয়ার্ড *",
  "Term (days) *": "মেয়াদ (দিন) *",
  "Entry Date": "এন্ট্রির তারিখ",
  "Entry date": "এন্ট্রির তারিখ",
  "Expiry Date (Automatic)": "মেয়াদ শেষের তারিখ (স্বয়ংক্রিয়)",
  "Expiry Date": "মেয়াদ শেষের তারিখ",
  "Expiry date": "মেয়াদ শেষের তারিখ",
  "Note": "নোট",
  "Save Renewal Entry": "রিনিউয়াল সেভ করুন",
  "Renewal History": "রিনিউয়াল ইতিহাস",
  "Search customer or machine": "কাস্টমার বা মেশিন দিয়ে খুঁজুন",
  "Days": "দিন",
  "Days left": "বাকি দিন",
  "Term": "মেয়াদ",
  "Remaining": "বাকি সময়",
  "Status": "স্ট্যাটাস",
  "PDF & Reports": "PDF ও রিপোর্ট",
  "Selected PDF / Print": "নির্বাচিত PDF / প্রিন্ট",
  "All machines": "সব মেশিন",
  "Active": "সক্রিয়",
  "Expiring within 7 days": "৭ দিন বাকি আছে",
  "Select all": "সব নির্বাচন",
  "Clear selection": "নির্বাচন বাতিল",
  "Print / PDF all": "সব প্রিন্ট / PDF",
  "Select": "নির্বাচন",
  "Machine no.": "মেশিন নম্বর",
  "Management": "ম্যানেজমেন্ট",
  "Recycle Bin": "রিসাইকেল বিন",
  "Company Settings": "কোম্পানির সেটিংস",
  "Company Name": "কোম্পানির নাম",
  "Phone": "ফোন",
  "Other Details": "অন্যান্য তথ্য",
  "Save Company Details": "কোম্পানির তথ্য সেভ করুন",
  "Security Password": "নিরাপত্তা পাসওয়ার্ড",
  "Current admin password": "বর্তমান অ্যাডমিন পাসওয়ার্ড",
  "New admin password": "নতুন অ্যাডমিন পাসওয়ার্ড",
  "Confirm new password": "নতুন পাসওয়ার্ড নিশ্চিত করুন",
  "Change Admin Password": "অ্যাডমিন পাসওয়ার্ড পরিবর্তন করুন",
  "Backup & Restore": "ব্যাকআপ ও রিস্টোর",
  "Download Backup": "ব্যাকআপ ডাউনলোড",
  "Restore Backup": "ব্যাকআপ রিস্টোর",
  "Deleted At": "মুছার সময়",
  "Type": "ধরন",
  "Details": "বিবরণ",
  "Admin Password Required": "অ্যাডমিন পাসওয়ার্ড প্রয়োজন",
  "Enter the admin password to continue.": "চালিয়ে যেতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Admin Password": "অ্যাডমিন পাসওয়ার্ড",
  "Confirm": "নিশ্চিত করুন",
  "Cancel": "বাতিল",
  "Renewal manager": "রিনিউয়াল ম্যানেজার",
  "Machine password:": "মেশিন পাসওয়ার্ড:",
  "Main Board ID:": "মেইন বোর্ড আইডি:",
  "Expires:": "মেয়াদ শেষ হবে:",
  "Remaining:": "বাকি সময়:",
  "Renew": "রিনিউ",
  "Renew / Entry": "রিনিউ / এন্ট্রি",
  "Edit Machine": "মেশিন এডিট",
  "Edit": "এডিট",
  "Delete": "ডিলিট",
  "Machine PDF": "মেশিন PDF",
  "Not set": "সেট করা নেই",
  "Model N/A": "মডেল নেই",
  "No renewal yet": "এখনো রিনিউয়াল নেই",
  "No machines found": "কোনো মেশিন পাওয়া যায়নি",
  "No customers found": "কোনো কাস্টমার পাওয়া যায়নি",
  "No entries": "কোনো এন্ট্রি নেই",
  "No renewals recorded yet.": "এখনো কোনো রিনিউয়াল নেই।",
  "This customer has no machines.": "এই কাস্টমারের কোনো মেশিন নেই।",
  "The recycle bin is empty": "রিসাইকেল বিন খালি",
  "Restore": "ফিরিয়ে আনুন",
  "Delete Forever": "চিরতরে মুছুন",
  "All renewals are up to date.": "সব রিনিউয়াল আপ-টু-ডেট আছে।",
  "Open": "খুলুন",
  "Expires today": "আজ শেষ দিন",
  "Due soon": "রিনিউ করুন",
  "No address on file": "ঠিকানা নেই",
  "Enter the admin password to edit this machine.": "এই মেশিন এডিট করতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Enter the admin password to edit this customer.": "এই কাস্টমার এডিট করতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Enter the admin password to delete this customer and their machines.": "এই কাস্টমার ও তার মেশিনগুলো মুছতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Enter the admin password to delete this machine.": "এই মেশিন মুছতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Enter the admin password to edit this renewal entry.": "এই রিনিউয়াল এন্ট্রি এডিট করতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Enter the admin password to delete this renewal entry.": "এই রিনিউয়াল এন্ট্রি মুছতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Enter the admin password to delete permanently.": "স্থায়ীভাবে মুছতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Enter machine number": "মেশিন নম্বর লিখুন",
  "Enter machine model": "মেশিন মডেল লিখুন",
  "Enter main board ID": "মেইন বোর্ড আইডি লিখুন",
  "Enter new password": "নতুন পাসওয়ার্ড লিখুন",
  "Payment / renewal note": "পেমেন্ট / রিনিউয়াল নোট",
  "Search customer, machine number or model": "কাস্টমার, মেশিন নম্বর বা মডেল দিয়ে খুঁজুন",
  "Select customer first": "আগে কাস্টমার নির্বাচন করুন",
  "Select a customer and a machine": "কাস্টমার ও মেশিন নির্বাচন করুন",
  "Enter the password and term": "পাসওয়ার্ড ও মেয়াদ দিন",
  "Renewal entry saved. The machine password has been updated.": "রিনিউয়াল এন্ট্রি সেভ হয়েছে। মেশিনের পাসওয়ার্ড আপডেট হয়েছে।",
  "Customer saved": "কাস্টমার সেভ হয়েছে",
  "Machine updated": "মেশিন আপডেট হয়েছে",
  "Machine saved": "মেশিন সেভ হয়েছে",
  "Incorrect admin password": "অ্যাডমিন পাসওয়ার্ড ভুল",
  "Current admin password is incorrect": "বর্তমান অ্যাডমিন পাসওয়ার্ড ভুল",
  "New passwords do not match": "নতুন পাসওয়ার্ড মিলছে না",
  "Admin password changed": "অ্যাডমিন পাসওয়ার্ড পরিবর্তন হয়েছে",
  "Backup restored": "ব্যাকআপ রিস্টোর হয়েছে",
  "Select a valid backup JSON file": "সঠিক ব্যাকআপ JSON ফাইল নির্বাচন করুন",
  "Replace current data with this backup?": "বর্তমান ডেটা এই ব্যাকআপ দিয়ে বদলাবেন?",
  "This machine has no renewal entry": "এই মেশিনের কোনো রিনিউয়াল এন্ট্রি নেই",
  "Select at least one machine to export": "এক্সপোর্ট করতে অন্তত একটি মেশিন নির্বাচন করুন",
  "No renewal entries": "কোনো রিনিউয়াল এন্ট্রি নেই",
  "Company settings saved": "কোম্পানির তথ্য সেভ হয়েছে",
  "Select language / ভাষা নির্বাচন করুন": "ভাষা নির্বাচন করুন",
  "Language / ভাষা": "ভাষা",
  "From": "থেকে",
  "To": "পর্যন্ত",
  "PDF / Print": "PDF / প্রিন্ট",
  "Google Drive Backup & Sync": "গুগল ড্রাইভ ব্যাকআপ ও সিঙ্ক",
  "Backup to Google Drive": "গুগল ড্রাইভে ব্যাকআপ নিন",
  "Restore from Google Drive": "গুগল ড্রাইভ থেকে রিস্টোর করুন",
  "Automatic Drive Backup": "স্বয়ংক্রিয় ড্রাইভ ব্যাকআপ",
  "Cloud Synced (Live)": "ক্লাউড সিঙ্কড (লাইভ)",
  "Sign in with Google": "গুগল দিয়ে সাইন ইন করুন",
  "Sign Out": "সাইন আউট"
};

const BN_PATTERNS: [string, string, number][] = [
  ['^(\\d+) days left$', '$1 দিন বাকি আছে', 1],
  ['^(\\d+) days overdue$', '$1 দিন আগে মেয়াদ শেষ', 1],
  ['^(\\d+) days$', '$1 দিন', 1],
  ['^(\\d+) machines$', '$1 টি মেশিন', 1],
  ['^(\\d+) customers?$', '$1 জন কাস্টমার', 1],
  ['^(\\d+) in good standing$', '$1 টি ভালো অবস্থায়', 1],
  ['^Machine (.+?) • (.+)$', 'মেশিন $1 • $2', 0],
];

const bnd = (x: any) => String(x).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[Number(d)]);

export default function App() {
  // Database State
  const [dbState, setDbState] = useState<StitchCareDB>(() => {
    try {
      const saved = localStorage.getItem(DBKEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return {
      customers: [],
      machines: [],
      entries: [],
      trash: [],
      settings: { lang: 'en', autoBackupDrive: true },
      adminPassword: '1234',
    };
  });

  // Auth & Cloud State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLiveSync, setIsLiveSync] = useState(false);
  const [driveBackups, setDriveBackups] = useState<DriveBackupFile[]>([]);
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [isBackingUpDrive, setIsBackingUpDrive] = useState(false);
  const [isRestoringDrive, setIsRestoringDrive] = useState(false);

  // Active Page & UI State
  const [activePage, setActivePage] = useState<'dashboard' | 'customers' | 'machines' | 'entry' | 'reports' | 'settings' | 'recycle'>('dashboard');
  const [detailCustomerId, setDetailCustomerId] = useState<string | null>(null);
  const [selectedMachineIds, setSelectedMachineIds] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Admin Password Modal
  const [adminModal, setAdminModal] = useState<{
    isOpen: boolean;
    purpose: string;
    action: (() => void) | null;
  }>({ isOpen: false, purpose: '', action: null });
  const [adminInputPassword, setAdminInputPassword] = useState('');

  // Confirmation Modal
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // Modal forms
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerEditId, setCustomerEditId] = useState<string | null>(null);
  const [cName, setCName] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cAddress, setCAddress] = useState('');

  const [isMachineModalOpen, setIsMachineModalOpen] = useState(false);
  const [machineEditId, setMachineEditId] = useState<string | null>(null);
  const [mCustomerId, setMCustomerId] = useState('');
  const [mNumber, setMNumber] = useState('');
  const [mModel, setMModel] = useState('');
  const [mBoard, setMBoard] = useState('');
  const [mPassword, setMPassword] = useState('');

  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [entryEditId, setEntryEditId] = useState<string | null>(null);
  const [eCustomerId, setECustomerId] = useState('');
  const [eMachineId, setEMachineId] = useState('');
  const [ePassword, setEPassword] = useState('');
  const [eDays, setEDays] = useState<number | string>(30);
  const [eDate, setEDate] = useState(isoToday());
  const [eExpiry, setEExpiry] = useState(addDays(isoToday(), 30));
  const [eNote, setENote] = useState('');

  // Search & Filters
  const [customerSearch, setCustomerSearch] = useState('');
  const [machineSearch, setMachineSearch] = useState('');
  const [machineCustomerFilter, setMachineCustomerFilter] = useState('');
  const [entrySearch, setEntrySearch] = useState('');

  // Reports
  const [rCustomer, setRCustomer] = useState('');
  const [rMachine, setRMachine] = useState('');
  const [reportSearch, setReportSearch] = useState('');
  const [rFrom, setRFrom] = useState('');
  const [rTo, setRTo] = useState('');
  const [isRcMenuOpen, setIsRcMenuOpen] = useState(false);
  const [reportCheckedMachines, setReportCheckedMachines] = useState<string[]>([]);

  // Print Preview
  const [printData, setPrintData] = useState<{
    isOpen: boolean;
    title: string;
    htmlContent: string;
  }>({ isOpen: false, title: '', htmlContent: '' });

  // Settings Forms
  const [sName, setSName] = useState(dbState.settings?.name || '');
  const [sPhone, setSPhone] = useState(dbState.settings?.phone || '');
  const [sAddress, setSAddress] = useState(dbState.settings?.address || '');
  const [sOther, setSOther] = useState(dbState.settings?.other || '');
  const [oldAdminPass, setOldAdminPass] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [confirmAdminPass, setConfirmAdminPass] = useState('');

  // Auto-backup debounce ref
  const autoBackupTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Localization helper
  const isBn = dbState.settings?.lang === 'bn';

  const t = useCallback((text: string) => {
    if (!isBn) return text;
    if (BN[text]) return BN[text];
    for (const [re, rep, conv] of BN_PATTERNS) {
      const m = text.match(new RegExp(re));
      if (m) {
        return rep.replace(/\$(\d)/g, (_, i) => (conv ? bnd(m[Number(i)]) : m[Number(i)]));
      }
    }
    return text;
  }, [isBn]);

  const showToast = useCallback((msg: string, duration = 4000) => {
    setToastMessage(t(msg));
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), duration);
  }, [t]);

  const formatAuthError = useCallback((e: any) => {
    const code = e?.code || '';
    const host = window.location.hostname;
    if (code === 'auth/unauthorized-domain') {
      return `Domain "${host}" is not authorized in Firebase. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Sign-in popup was closed before completing. If Google showed Error 403 (Access blocked), add your Gmail to Test Users or Publish App in Google Cloud Console.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Google Sign-In is disabled in Firebase Console → Authentication → Sign-in method.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error while connecting to Google. Check your internet connection and try again.';
    }
    return `Sign-in failed (${code || 'error'}): ${e?.message || 'Please try again.'}`;
  }, []);

  // Save to LocalStorage whenever dbState changes
  useEffect(() => {
    localStorage.setItem(DBKEY, JSON.stringify(dbState));
  }, [dbState]);

  // Auth state listener
  useEffect(() => {
    const unsub = initAuth(
      (user) => {
        setCurrentUser(user);
        setAuthError(null);
      },
      () => {
        setCurrentUser(null);
        setIsLiveSync(false);
      },
      (err) => {
        const msg = formatAuthError(err);
        setAuthError(msg);
        showToast(msg, 7000);
      }
    );
    return () => unsub();
  }, [formatAuthError, showToast]);

  // Sync settings inputs when dbState updates
  useEffect(() => {
    if (dbState.settings) {
      setSName(dbState.settings.name || '');
      setSPhone(dbState.settings.phone || '');
      setSAddress(dbState.settings.address || '');
      setSOther(dbState.settings.other || '');
    }
  }, [dbState.settings]);

  // Firebase Real-time Synchronization
  useEffect(() => {
    if (!currentUser) {
      setIsLiveSync(false);
      return;
    }

    setIsLiveSync(true);

    // Initial check: if Firestore is empty but localStorage has existing data, seed to Firestore
    const seedIfNeeded = async () => {
      try {
        const custSnap = await getDocs(collection(db, 'customers'));
        if (custSnap.empty && dbState.customers.length > 0) {
          const batch = writeBatch(db);
          dbState.customers.forEach(c => batch.set(doc(db, 'customers', c.id), c));
          dbState.machines.forEach(m => batch.set(doc(db, 'machines', m.id), m));
          dbState.entries.forEach(e => batch.set(doc(db, 'entries', e.id), e));
          dbState.trash.forEach(tr => batch.set(doc(db, 'trash', tr.id), tr));
          batch.set(doc(db, 'settings', 'config'), {
            ...dbState.settings,
            adminPassword: dbState.adminPassword || '1234',
          });
          await batch.commit();
        }
      } catch (err) {
        console.warn('Seeding check:', err);
      }
    };
    seedIfNeeded();

    // Listen to customers
    const unsubCust = onSnapshot(collection(db, 'customers'), (snap) => {
      const items: Customer[] = [];
      snap.forEach(d => items.push(d.data() as Customer));
      setDbState(prev => ({ ...prev, customers: items }));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'customers'));

    // Listen to machines
    const unsubMach = onSnapshot(collection(db, 'machines'), (snap) => {
      const items: Machine[] = [];
      snap.forEach(d => items.push(d.data() as Machine));
      setDbState(prev => ({ ...prev, machines: items }));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'machines'));

    // Listen to entries
    const unsubEntries = onSnapshot(collection(db, 'entries'), (snap) => {
      const items: Entry[] = [];
      snap.forEach(d => items.push(d.data() as Entry));
      setDbState(prev => ({ ...prev, entries: items }));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'entries'));

    // Listen to trash
    const unsubTrash = onSnapshot(collection(db, 'trash'), (snap) => {
      const items: TrashItem[] = [];
      snap.forEach(d => items.push(d.data() as TrashItem));
      setDbState(prev => ({ ...prev, trash: items }));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'trash'));

    // Listen to settings
    const unsubSettings = onSnapshot(doc(db, 'settings', 'config'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setDbState(prev => ({
          ...prev,
          settings: {
            ...prev.settings,
            ...data,
          },
          adminPassword: data.adminPassword || prev.adminPassword || '1234',
        }));
      }
    }, (err) => handleFirestoreError(err, OperationType.GET, 'settings/config'));

    return () => {
      unsubCust();
      unsubMach();
      unsubEntries();
      unsubTrash();
      unsubSettings();
    };
  }, [currentUser]);

  // Automatic Google Drive backup trigger (debounced by 30 seconds upon database change)
  useEffect(() => {
    if (!currentUser || !dbState.settings?.autoBackupDrive) return;

    if (autoBackupTimerRef.current) {
      clearTimeout(autoBackupTimerRef.current);
    }

    autoBackupTimerRef.current = setTimeout(async () => {
      try {
        const token = await getAccessToken();
        if (token) {
          const res = await uploadBackupToDrive(dbState, token);
          setDbState(prev => ({
            ...prev,
            settings: {
              ...prev.settings,
              lastDriveBackupTime: new Date().toLocaleTimeString(),
              lastDriveBackupFile: res.name,
            },
          }));
        }
      } catch (e) {
        console.warn('Auto backup to Drive skipped:', e);
      }
    }, 30000);

    return () => {
      if (autoBackupTimerRef.current) {
        clearTimeout(autoBackupTimerRef.current);
      }
    };
  }, [dbState.customers, dbState.machines, dbState.entries, currentUser, dbState.settings?.autoBackupDrive]);

  // Helpers to get Customer / Machine / Current Entry
  const getCustomer = useCallback((id: string) => dbState.customers.find(c => c.id === id), [dbState.customers]);
  const getMachine = useCallback((id: string) => dbState.machines.find(m => m.id === id), [dbState.machines]);
  const getCurrentEntry = useCallback((machineId: string) => {
    return dbState.entries
      .filter(e => e.machineId === machineId)
      .sort((a, b) => b.created.localeCompare(a.created))[0];
  }, [dbState.entries]);

  const activeEntriesList = useMemo(() => {
    return dbState.machines
      .map(m => ({ m, c: getCustomer(m.customerId), e: getCurrentEntry(m.id) }))
      .filter(x => x.c && x.e) as { m: Machine; c: Customer; e: Entry }[];
  }, [dbState.machines, getCustomer, getCurrentEntry]);

  // Admin Request Wrapper
  const requestAdmin = useCallback((purpose: string, action: () => void) => {
    setAdminInputPassword('');
    setAdminModal({
      isOpen: true,
      purpose: t(purpose),
      action,
    });
  }, [t]);

  const handleConfirmAdmin = () => {
    const pass = dbState.adminPassword || '1234';
    if (adminInputPassword !== pass) {
      showToast('Incorrect admin password');
      setAdminInputPassword('');
      return;
    }
    const act = adminModal.action;
    setAdminModal({ isOpen: false, purpose: '', action: null });
    setAdminInputPassword('');
    if (act) act();
  };

  // Google Sign In
  const handleGoogleSignIn = async () => {
    try {
      setAuthError(null);
      showToast('Signing in with Google...');
      const res = await googleSignIn();
      if (res?.user) {
        setCurrentUser(res.user);
        setAuthError(null);
        showToast('Successfully connected with Google & Firebase Live Sync!');
      }
    } catch (e: any) {
      console.error('Google sign-in error:', e);
      const msg = formatAuthError(e);
      setAuthError(msg);
      showToast(msg, 7000);
    }
  };

  // Google Sign Out
  const handleGoogleSignOut = async () => {
    await logout();
    setCurrentUser(null);
    setIsLiveSync(false);
    showToast('Signed out. Local storage mode active.');
  };

  // Manual Backup to Google Drive
  const handleManualDriveBackup = async () => {
    try {
      setIsBackingUpDrive(true);
      const token = await getAccessToken();
      if (!token) {
        showToast('Please sign in with Google first.');
        await handleGoogleSignIn();
        return;
      }
      const res = await uploadBackupToDrive(dbState, token);
      const timeStr = new Date().toLocaleTimeString();
      setDbState(prev => ({
        ...prev,
        settings: {
          ...prev.settings,
          lastDriveBackupTime: timeStr,
          lastDriveBackupFile: res.name,
        },
      }));
      if (currentUser) {
        await setDoc(doc(db, 'settings', 'config'), {
          ...dbState.settings,
          lastDriveBackupTime: timeStr,
          lastDriveBackupFile: res.name,
        }, { merge: true });
      }
      showToast(`Backup saved to Google Drive: ${res.name}`);
    } catch (err: any) {
      console.error(err);
      showToast(`Drive backup error: ${err.message || 'Failed'}`);
    } finally {
      setIsBackingUpDrive(false);
    }
  };

  // Open Drive Backups List
  const handleOpenDriveRestore = async () => {
    try {
      const token = await getAccessToken();
      if (!token) {
        showToast('Please sign in with Google first.');
        await handleGoogleSignIn();
        return;
      }
      showToast('Fetching backups from Google Drive...');
      const list = await listDriveBackups(token);
      setDriveBackups(list);
      setIsDriveModalOpen(true);
    } catch (err: any) {
      console.error(err);
      showToast(`Could not load Drive backups: ${err.message || 'Failed'}`);
    }
  };

  // Restore from Drive File
  const handleSelectDriveBackupToRestore = (file: DriveBackupFile) => {
    requestAdmin(`Confirm restoring backup "${file.name}"? This will update current data.`, async () => {
      try {
        setIsRestoringDrive(true);
        const token = await getAccessToken();
        const restored = await downloadDriveBackup(file.id, token || undefined);
        setDbState(restored);

        // If connected to Firestore, sync the restored data
        if (currentUser) {
          const batch = writeBatch(db);
          restored.customers.forEach(c => batch.set(doc(db, 'customers', c.id), c));
          restored.machines.forEach(m => batch.set(doc(db, 'machines', m.id), m));
          restored.entries.forEach(e => batch.set(doc(db, 'entries', e.id), e));
          restored.trash.forEach(tr => batch.set(doc(db, 'trash', tr.id), tr));
          batch.set(doc(db, 'settings', 'config'), {
            ...restored.settings,
            adminPassword: restored.adminPassword || '1234',
          });
          await batch.commit();
        }

        setIsDriveModalOpen(false);
        showToast('Backup successfully restored from Google Drive!');
      } catch (e: any) {
        console.error(e);
        showToast(`Restore failed: ${e.message || 'Error'}`);
      } finally {
        setIsRestoringDrive(false);
      }
    });
  };

  // Local JSON Backup Download
  const handleDownloadLocalBackup = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(dbState, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `stitchcare-backup-${isoToday()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('Backup file downloaded.');
  };

  // Local JSON Restore
  const handleRestoreLocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const json = JSON.parse(evt.target?.result as string);
        if (!Array.isArray(json.customers) || !Array.isArray(json.machines) || !Array.isArray(json.entries)) {
          throw new Error();
        }
        setConfirmModal({
          isOpen: true,
          message: 'Replace current data with this backup?',
          onConfirm: async () => {
            setDbState(json);
            if (currentUser) {
              const batch = writeBatch(db);
              json.customers.forEach((c: Customer) => batch.set(doc(db, 'customers', c.id), c));
              json.machines.forEach((m: Machine) => batch.set(doc(db, 'machines', m.id), m));
              json.entries.forEach((en: Entry) => batch.set(doc(db, 'entries', en.id), en));
              if (Array.isArray(json.trash)) {
                json.trash.forEach((tr: TrashItem) => batch.set(doc(db, 'trash', tr.id), tr));
              }
              batch.set(doc(db, 'settings', 'config'), {
                ...json.settings,
                adminPassword: json.adminPassword || '1234',
              });
              await batch.commit();
            }
            setConfirmModal(null);
            showToast('Backup restored');
          },
        });
      } catch (err) {
        showToast('Select a valid backup JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Customer Actions
  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = customerEditId || uid();
    const newCust: Customer = {
      id,
      name: cName.trim(),
      company: cCompany.trim(),
      phone: cPhone.trim(),
      address: cAddress.trim(),
      updatedAt: new Date().toISOString(),
    };

    setDbState(prev => {
      const exists = prev.customers.some(c => c.id === id);
      return {
        ...prev,
        customers: exists
          ? prev.customers.map(c => (c.id === id ? newCust : c))
          : [...prev.customers, newCust],
      };
    });

    if (currentUser) {
      try {
        await setDoc(doc(db, 'customers', id), newCust);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
      }
    }

    setIsCustomerModalOpen(false);
    setCustomerEditId(null);
    setCName('');
    setCCompany('');
    setCPhone('');
    setCAddress('');
    showToast('Customer saved');
  };

  const handleEditCustomer = (id: string) => {
    requestAdmin('Enter the admin password to edit this customer.', () => {
      const c = getCustomer(id);
      if (!c) return;
      setCustomerEditId(c.id);
      setCName(c.name);
      setCCompany(c.company || '');
      setCPhone(c.phone);
      setCAddress(c.address || '');
      setIsCustomerModalOpen(true);
    });
  };

  const handleDeleteCustomer = (id: string) => {
    requestAdmin('Enter the admin password to delete this customer and their machines.', async () => {
      const c = getCustomer(id);
      if (!c) return;
      const ms = dbState.machines.filter(m => m.customerId === id);
      const mIds = ms.map(m => m.id);
      const en = dbState.entries.filter(e => mIds.includes(e.machineId));

      const newTrash: TrashItem[] = [
        {
          id: uid(),
          type: 'Customer',
          label: `${c.name} • ${c.phone}`,
          item: c,
          deleted: new Date().toLocaleString(),
        },
        ...ms.map(m => ({
          id: uid(),
          type: 'Machine' as const,
          label: `${c.name} • ${m.machineNo}`,
          item: m,
          deleted: new Date().toLocaleString(),
        })),
        ...en.map(e => ({
          id: uid(),
          type: 'Renewal' as const,
          label: `${c.name} • ${e.board} • ${e.expiry}`,
          item: e,
          deleted: new Date().toLocaleString(),
        })),
      ];

      setDbState(prev => ({
        ...prev,
        customers: prev.customers.filter(x => x.id !== id),
        machines: prev.machines.filter(m => m.customerId !== id),
        entries: prev.entries.filter(e => !mIds.includes(e.machineId)),
        trash: [...prev.trash, ...newTrash],
      }));

      if (detailCustomerId === id) {
        setDetailCustomerId(null);
      }

      if (currentUser) {
        try {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'customers', id));
          ms.forEach(m => batch.delete(doc(db, 'machines', m.id)));
          en.forEach(e => batch.delete(doc(db, 'entries', e.id)));
          newTrash.forEach(tr => batch.set(doc(db, 'trash', tr.id), tr));
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `customers/${id}`);
        }
      }
    });
  };

  // Machine Actions
  const handleSaveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mCustomerId) {
      showToast('Select customer');
      return;
    }
    const id = machineEditId || uid();
    const newMach: Machine = {
      id,
      customerId: mCustomerId,
      machineNo: mNumber.trim(),
      model: mModel.trim(),
      board: mBoard.trim(),
      password: mPassword.trim(),
      updatedAt: new Date().toISOString(),
    };

    setDbState(prev => {
      const exists = prev.machines.some(m => m.id === id);
      return {
        ...prev,
        machines: exists
          ? prev.machines.map(m => (m.id === id ? newMach : m))
          : [...prev.machines, newMach],
      };
    });

    if (currentUser) {
      try {
        await setDoc(doc(db, 'machines', id), newMach);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `machines/${id}`);
      }
    }

    setIsMachineModalOpen(false);
    setMachineEditId(null);
    setMNumber('');
    setMModel('');
    setMBoard('');
    setMPassword('');
    showToast(machineEditId ? 'Machine updated' : 'Machine saved');
  };

  const handleEditMachine = (id: string) => {
    requestAdmin('Enter the admin password to edit this machine.', () => {
      const m = getMachine(id);
      if (!m) return;
      setMachineEditId(m.id);
      setMCustomerId(m.customerId);
      setMNumber(m.machineNo);
      setMModel(m.model || '');
      setMBoard(m.board || '');
      setMPassword(m.password || '');
      setIsMachineModalOpen(true);
    });
  };

  const handleDeleteMachine = (id: string) => {
    requestAdmin('Enter the admin password to delete this machine.', async () => {
      const m = getMachine(id);
      if (!m) return;
      const c = getCustomer(m.customerId);
      const en = dbState.entries.filter(e => e.machineId === id);

      const newTrash: TrashItem[] = [
        {
          id: uid(),
          type: 'Machine',
          label: `${c?.name || ''} • ${m.machineNo}`,
          item: m,
          deleted: new Date().toLocaleString(),
        },
        ...en.map(e => ({
          id: uid(),
          type: 'Renewal' as const,
          label: `${m.machineNo} • ${e.expiry}`,
          item: e,
          deleted: new Date().toLocaleString(),
        })),
      ];

      setDbState(prev => ({
        ...prev,
        machines: prev.machines.filter(x => x.id !== id),
        entries: prev.entries.filter(e => e.machineId !== id),
        trash: [...prev.trash, ...newTrash],
      }));

      if (currentUser) {
        try {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'machines', id));
          en.forEach(e => batch.delete(doc(db, 'entries', e.id)));
          newTrash.forEach(tr => batch.set(doc(db, 'trash', tr.id), tr));
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `machines/${id}`);
        }
      }
    });
  };

  // Renewal Entry Actions
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = getMachine(eMachineId);
    const c = m && getCustomer(m.customerId);
    if (!m || !c) {
      showToast('Select a customer and a machine');
      return;
    }
    if (!ePassword || !eDays || !eExpiry) {
      showToast('Enter the password and term');
      return;
    }

    const id = entryEditId || uid();
    const newEntry: Entry = {
      id,
      machineId: m.id,
      customerId: c.id,
      board: m.board || '',
      password: ePassword,
      days: Number(eDays),
      date: eDate,
      expiry: eExpiry,
      note: eNote.trim(),
      created: new Date().toISOString(),
    };

    setDbState(prev => {
      const exists = prev.entries.some(x => x.id === id);
      const updatedEntries = exists
        ? prev.entries.map(x => (x.id === id ? newEntry : x))
        : [...prev.entries, newEntry];

      // New entry also updates current password on machine record
      const updatedMachines = prev.machines.map(mach =>
        mach.id === m.id ? { ...mach, password: newEntry.password } : mach
      );

      return {
        ...prev,
        entries: updatedEntries,
        machines: updatedMachines,
      };
    });

    if (currentUser) {
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'entries', id), newEntry);
        batch.set(doc(db, 'machines', m.id), { password: newEntry.password }, { merge: true });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `entries/${id}`);
      }
    }

    setIsEntryModalOpen(false);
    setEntryEditId(null);
    setECustomerId('');
    setEMachineId('');
    setEPassword('');
    setEDays(30);
    setEDate(isoToday());
    setEExpiry(addDays(isoToday(), 30));
    setENote('');
    showToast('Renewal entry saved. The machine password has been updated.');
  };

  const handleEditEntry = (id: string) => {
    requestAdmin('Enter the admin password to edit this renewal entry.', () => {
      const en = dbState.entries.find(x => x.id === id);
      if (!en) return;
      setEntryEditId(en.id);
      setECustomerId(en.customerId);
      setEMachineId(en.machineId);
      setEPassword(en.password);
      setEDays(en.days);
      setEDate(en.date);
      setEExpiry(en.expiry);
      setENote(en.note || '');
      setIsEntryModalOpen(true);
    });
  };

  const handleDeleteEntry = (id: string) => {
    requestAdmin('Enter the admin password to delete this renewal entry.', async () => {
      const en = dbState.entries.find(x => x.id === id);
      if (!en) return;
      const c = getCustomer(en.customerId);
      const m = getMachine(en.machineId);

      const trashItem: TrashItem = {
        id: uid(),
        type: 'Renewal',
        label: `${c?.name || ''} • ${m?.machineNo || ''} • ${en.expiry}`,
        item: en,
        deleted: new Date().toLocaleString(),
      };

      setDbState(prev => ({
        ...prev,
        entries: prev.entries.filter(x => x.id !== id),
        trash: [...prev.trash, trashItem],
      }));

      if (currentUser) {
        try {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'entries', id));
          batch.set(doc(db, 'trash', trashItem.id), trashItem);
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `entries/${id}`);
        }
      }
    });
  };

  // Trash & Recycle Bin Actions
  const handleRestoreTrash = async (id: string) => {
    const item = dbState.trash.find(x => x.id === id);
    if (!item) return;

    setDbState(prev => {
      const newTrash = prev.trash.filter(x => x.id !== id);
      if (item.type === 'Customer') {
        return { ...prev, customers: [...prev.customers, item.item], trash: newTrash };
      } else if (item.type === 'Machine') {
        return { ...prev, machines: [...prev.machines, item.item], trash: newTrash };
      } else {
        return { ...prev, entries: [...prev.entries, item.item], trash: newTrash };
      }
    });

    if (currentUser) {
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'trash', id));
        if (item.type === 'Customer') {
          batch.set(doc(db, 'customers', item.item.id), item.item);
        } else if (item.type === 'Machine') {
          batch.set(doc(db, 'machines', item.item.id), item.item);
        } else {
          batch.set(doc(db, 'entries', item.item.id), item.item);
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `trash/${id}`);
      }
    }
    showToast('Restore');
  };

  const handlePermanentDelete = (id: string) => {
    requestAdmin('Enter the admin password to delete permanently.', async () => {
      setDbState(prev => ({
        ...prev,
        trash: prev.trash.filter(x => x.id !== id),
      }));

      if (currentUser) {
        try {
          await deleteDoc(doc(db, 'trash', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `trash/${id}`);
        }
      }
      showToast('Deleted forever');
    });
  };

  // Settings Save
  const handleSaveCompanySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const newSettings: Settings = {
      ...dbState.settings,
      name: sName.trim(),
      phone: sPhone.trim(),
      address: sAddress.trim(),
      other: sOther.trim(),
    };
    setDbState(prev => ({ ...prev, settings: newSettings }));

    if (currentUser) {
      try {
        await setDoc(doc(db, 'settings', 'config'), newSettings, { merge: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/config');
      }
    }
    showToast('Company settings saved');
  };

  const handleChangeAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentPass = dbState.adminPassword || '1234';
    if (oldAdminPass !== currentPass) {
      showToast('Current admin password is incorrect');
      return;
    }
    if (newAdminPass !== confirmAdminPass) {
      showToast('New passwords do not match');
      return;
    }

    setDbState(prev => ({ ...prev, adminPassword: newAdminPass }));

    if (currentUser) {
      try {
        await setDoc(doc(db, 'settings', 'config'), { adminPassword: newAdminPass }, { merge: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/config');
      }
    }

    setOldAdminPass('');
    setNewAdminPass('');
    setConfirmAdminPass('');
    showToast('Admin password changed');
  };

  // Language switch
  const handleLanguageChange = async (lang: 'en' | 'bn') => {
    const updated = { ...dbState.settings, lang };
    setDbState(prev => ({ ...prev, settings: updated }));
    if (currentUser) {
      try {
        await setDoc(doc(db, 'settings', 'config'), { lang }, { merge: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/config');
      }
    }
  };

  // WhatsApp Reminder Link
  const getWaLink = (en: Entry) => {
    const c = getCustomer(en.customerId);
    const m = getMachine(en.machineId);
    if (!c?.phone) return '#';
    const n = remaining(en.expiry);
    let msg: string;
    if (isBn) {
      const left = n < 0 ? 'মেয়াদ শেষ হয়ে গেছে' : n === 0 ? 'আজ মেয়াদ শেষ হচ্ছে' : `${bnd(n)} দিন বাকি আছে`;
      msg = `প্রিয় ${c.name}, আপনার এমব্রয়ডারি মেশিন ${m?.machineNo || ''} (${m?.model || ''})-এর রিনিউয়াল ${left}। মেশিন চালু রাখতে অনুগ্রহ করে পেমেন্ট করে রিনিউ করুন। ধন্যবাদ।`;
    } else {
      const left = n < 0 ? 'has expired' : n === 0 ? 'expires today' : `expires in ${n} days`;
      msg = `Hello ${c.name}, the renewal for your embroidery machine ${m?.machineNo || ''} (${m?.model || ''}) ${left}. Please complete the payment and renew to keep the machine running. Thank you.`;
    }
    return `https://wa.me/${c.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`;
  };

  // Copy text helper
  const handleCopy = (text: string | undefined | null, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      showToast('Copied to clipboard');
    }).catch(() => {
      showToast('Copy failed');
    });
  };

  // Report & Print Table Generation
  const renderReportTableHtml = (rows: { m: Machine; c: Customer; e?: Entry }[]) => {
    return `<table class="rpt"><thead><tr><th class="sl">SL</th><th>${t('Customer')}</th><th>${t('Mobile')}</th><th>${t('Machine no.')}</th><th>${t('Model')}</th><th>${t('Main Board ID')}</th><th>${t('Entry Date')}</th><th>${t('Expiry Date')}</th><th>${t('Term')}</th><th>${t('Days left')}</th></tr></thead><tbody>${rows.map((x, i) => {
      const hasEntry = !!x.e;
      const n = hasEntry ? remaining(x.e!.expiry) : 0;
      const cls = !hasEntry ? 'rn' : n < 0 ? 'rx' : n <= 7 ? 'rw' : 'ro';
      const pw = x.e?.password || x.m.password || '';
      const leftTxt = !hasEntry ? t('No renewal yet') : n < 0 ? t(`${Math.abs(n)} days overdue`) : n === 0 ? t('Expires today') : t(`${n} days left`);
      return `<tr><td class="sl">${i + 1}</td><td><b>${esc(x.c.name)}</b>${x.c.company ? `<div class="rsub">${esc(x.c.company)}</div>` : ''}</td><td class="nw">${esc(x.c.phone)}</td><td class="nw">${esc(x.m.machineNo)}</td><td class="nw">${esc(x.m.model)}</td><td class="idcell"><div class="bid">${esc(x.e?.board || x.m.board || '')}</div><div class="pwl">${t('Password')}</div><div class="pwv">${esc(pw)}</div></td><td class="nw">${esc(x.e?.date || '—')}</td><td class="nw"><b>${esc(x.e?.expiry || '—')}</b></td><td class="nw">${!hasEntry ? '—' : t(`${x.e!.days} days`)}</td><td class="nw"><span class="rpill ${cls}">${leftTxt}</span></td></tr>`;
    }).join('')}</tbody></table>`;
  };

  const openPrintWindow = (title: string, contentHtml: string) => {
    setPrintData({
      isOpen: true,
      title: t(title),
      htmlContent: contentHtml,
    });
    document.body.classList.add('viewing');
    // Directly trigger print / save as PDF dialog immediately
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const closePrintWindow = () => {
    setPrintData({ isOpen: false, title: '', htmlContent: '' });
    document.body.classList.remove('viewing');
  };

  // Filtered reports calculation
  const filteredReportItems = useMemo(() => {
    const q = reportSearch.toLowerCase();
    return activeEntriesList.filter(x => {
      const n = remaining(x.e.expiry);
      const match = `${x.c.name} ${x.m.machineNo} ${x.m.model} ${x.e.board}`.toLowerCase().includes(q);
      const matchCust = !rCustomer || x.c.id === rCustomer;
      const matchMach = !rMachine || x.m.id === rMachine;
      const matchFrom = !rFrom || x.e.date >= rFrom;
      const matchTo = !rTo || x.e.date <= rTo;
      return match && matchCust && matchMach && matchFrom && matchTo;
    }).sort((a, b) => remaining(a.e.expiry) - remaining(b.e.expiry));
  }, [activeEntriesList, reportSearch, rCustomer, rMachine, rFrom, rTo]);

  // Dashboard Stats
  const expiredCount = useMemo(() => activeEntriesList.filter(x => remaining(x.e.expiry) < 0).length, [activeEntriesList]);
  const dueSoonEntries = useMemo(() => activeEntriesList.filter(x => {
    const n = remaining(x.e.expiry);
    return n >= 0 && n <= 7;
  }), [activeEntriesList]);
  const activeCount = useMemo(() => activeEntriesList.length - expiredCount, [activeEntriesList, expiredCount]);

  const outlookBuckets = useMemo(() => {
    const total = activeEntriesList.length;
    const b1 = expiredCount;
    const b2 = dueSoonEntries.length;
    const b3 = activeEntriesList.filter(x => {
      const n = remaining(x.e.expiry);
      return n > 7 && n <= 30;
    }).length;
    const b4 = activeEntriesList.filter(x => remaining(x.e.expiry) > 30).length;
    const maxVal = Math.max(1, b1, b2, b3, b4);
    return [
      { label: t('Expired'), count: b1, cls: 'bad', pct: (b1 / maxVal) * 100 },
      { label: t('0-7 days'), count: b2, cls: 'warn', pct: (b2 / maxVal) * 100 },
      { label: t('8-30 days'), count: b3, cls: 'info', pct: (b3 / maxVal) * 100 },
      { label: t('Over 30 days'), count: b4, cls: 'ok', pct: (b4 / maxVal) * 100 },
    ];
  }, [activeEntriesList, expiredCount, dueSoonEntries, t]);

  const recentRenewals = useMemo(() => {
    return [...dbState.entries]
      .sort((a, b) => b.created.localeCompare(a.created))
      .slice(0, 8);
  }, [dbState.entries]);

  return (
    <div className="layout">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="toast no-print" role="status">
          {toastMessage}
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmModal && (
        <div className="cfmback no-print">
          <div className="cfmbox">
            <p>{t(confirmModal.message)}</p>
            <div className="rowactions">
              <button className="btn" onClick={confirmModal.onConfirm}>
                {t('Confirm')}
              </button>
              <button className="btn ghost" onClick={() => setConfirmModal(null)}>
                {t('Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Password Modal */}
      {adminModal.isOpen && (
        <div className="modalback show" onClick={(e) => { if (e.target === e.currentTarget) setAdminModal({ isOpen: false, purpose: '', action: null }); }}>
          <div className="modal">
            <h2>{t('Admin Password Required')}</h2>
            <p id="passwordPurpose">{adminModal.purpose}</p>
            <div className="field">
              <label>{t('Admin Password')}</label>
              <input
                type="password"
                autoComplete="current-password"
                value={adminInputPassword}
                onChange={(e) => setAdminInputPassword(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleConfirmAdmin(); }}
                autoFocus
              />
            </div>
            <div className="rowactions">
              <button className="btn" onClick={handleConfirmAdmin}>
                {t('Confirm')}
              </button>
              <button className="btn ghost" onClick={() => setAdminModal({ isOpen: false, purpose: '', action: null })}>
                {t('Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="logo">
          <div className="logoMark">SC</div>
          <div>
            <b>StitchCare</b>
            <small id="brandSub">{dbState.settings?.name || t('Renewal manager')}</small>
          </div>
        </div>
        <nav className="nav">
          <button
            className={activePage === 'dashboard' ? 'active' : ''}
            onClick={() => { setActivePage('dashboard'); window.scrollTo(0, 0); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z"/></svg>
            <span className="navtxt">{t('Dashboard')}</span>
          </button>
          <button
            className={activePage === 'entry' ? 'active' : ''}
            onClick={() => { setActivePage('entry'); window.scrollTo(0, 0); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
            <span className="navtxt">{t('Entry')}</span>
          </button>
          <button
            className={activePage === 'customers' ? 'active' : ''}
            onClick={() => { setActivePage('customers'); window.scrollTo(0, 0); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/></svg>
            <span className="navtxt">{t('Customers')}</span>
          </button>
          <button
            className={activePage === 'machines' ? 'active' : ''}
            onClick={() => { setActivePage('machines'); window.scrollTo(0, 0); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h4M7 14h10"/></svg>
            <span className="navtxt">{t('Machines')}</span>
          </button>
          <button
            className={activePage === 'reports' ? 'active' : ''}
            onClick={() => { setActivePage('reports'); window.scrollTo(0, 0); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
            <span className="navtxt">{t('PDF & Reports')}</span>
          </button>
          <button
            className={activePage === 'settings' ? 'active' : ''}
            onClick={() => { setActivePage('settings'); window.scrollTo(0, 0); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>
            <span className="navtxt">{t('Settings')}</span>
          </button>
        </nav>

        {/* Sidebar Sync Status */}
        <div className="sidebar-footer">
          {currentUser ? (
            <div style={{ color: '#aab4c3', fontSize: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#10b981', fontWeight: 800 }}>
                <span className="sync-dot" />
                <span>{t('Cloud Synced (Live)')}</span>
              </div>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: '4px' }}>
                {currentUser.email}
              </div>
            </div>
          ) : (
            <div style={{ color: '#aab4c3', fontSize: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#f59e0b', fontWeight: 700 }}>
                <span className="sync-dot offline" />
                <span>Local Storage</span>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main>

        {/* 1. DASHBOARD PAGE */}
        <section className={`page ${activePage === 'dashboard' ? 'active' : ''}`} id="dashboard">
          {dueSoonEntries.length > 0 && (
            <div className="dashtop">
              <div className="redalert" id="dueAlert">
                <div className="alerthead">
                  <svg viewBox="0 0 24 24"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>
                  <span>{t('Expiring soon')}</span>
                </div>
                {dueSoonEntries.map(x => (
                  <div className="alertrow" key={x.e.id}>
                    <div className="arinfo">
                      <b>{x.c.name}</b>
                      <div className="achips">
                        <span className="achip hash">#{x.m.machineNo}</span>
                        <span className="achip">
                          <svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/></svg>
                          {x.m.model || x.e.board || ''}
                        </span>
                      </div>
                      <span className="apill">
                        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                        <span>{t(`${remaining(x.e.expiry)} days left`)}</span>
                      </span>
                      <div className="adate">
                        <span>{t('Expires')}:</span> <b>{x.e.expiry}</b>
                      </div>
                      <div className="aact">
                        <button
                          type="button"
                          className="arenew"
                          onClick={() => {
                            setECustomerId(x.c.id);
                            setEMachineId(x.m.id);
                            setIsEntryModalOpen(true);
                            setActivePage('entry');
                          }}
                        >
                          <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12A9 9 0 0 1 18.5 5.8L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/></svg>
                          <span>{t('Renew')}</span>
                        </button>
                        <a
                          className="awa"
                          target="_blank"
                          rel="noopener noreferrer"
                          href={getWaLink(x.e)}
                        >
                          <svg viewBox="0 0 24 24"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.7-5.2A8.5 8.5 0 1 1 21 11.5z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/></svg>
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* KPI CARDS */}
          <div className="kpis">
            <div className="kpi k-mach">
              <span className="kico">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h4M7 14h10"/></svg>
              </span>
              <div className="kl">{t('Machines')}</div>
              <b>{isBn ? bnd(dbState.machines.length) : dbState.machines.length}</b>
            </div>
            <div className="kpi k-cust">
              <span className="kico">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/></svg>
              </span>
              <div className="kl">{t('Customers')}</div>
              <b>{isBn ? bnd(dbState.customers.length) : dbState.customers.length}</b>
            </div>
            <div className="kpi k-act">
              <span className="kico">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>
              </span>
              <div className="kl">{t('Active machines')}</div>
              <b>{isBn ? bnd(activeCount) : activeCount}</b>
            </div>
            <div className="kpi k-exp">
              <span className="kico">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
              </span>
              <div className="kl">{t('Expired')}</div>
              <b>{isBn ? bnd(expiredCount) : expiredCount}</b>
            </div>
          </div>

          {/* EXPIRY OUTLOOK */}
          <div className="dashgrid">
            <div className="panel">
              <div className="panelhead">
                <div><h2>{t('Expiry outlook')}</h2></div>
              </div>
              <div id="outlook">
                {outlookBuckets.map(b => (
                  <div className="orow" key={b.label}>
                    <span>{b.label}</span>
                    <div className="track">
                      <i className={b.cls} style={{ width: `${b.pct}%` }} />
                    </div>
                    <b>{isBn ? bnd(b.count) : b.count}</b>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* RECENT RENEWALS */}
          <div className="panel">
            <div className="panelhead">
              <div><h2>{t('Recent renewals')}</h2></div>
              <button
                className="btn sm"
                onClick={() => {
                  setEntryEditId(null);
                  setIsEntryModalOpen(true);
                }}
              >
                {t('New entry')}
              </button>
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Customer')}</th>
                    <th>{t('Machine')}</th>
                    <th>{t('Entry date')}</th>
                    <th>{t('Term')}</th>
                    <th>{t('Expiry date')}</th>
                    <th>{t('Status')}</th>
                    <th>PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRenewals.length === 0 ? (
                    <tr><td colSpan={7} className="empty">{t('No renewals recorded yet.')}</td></tr>
                  ) : (
                    recentRenewals.map(en => {
                      const c = getCustomer(en.customerId);
                      const m = getMachine(en.machineId);
                      const n = remaining(en.expiry);
                      const statusTag = n < 0 ? (
                        <span className="tag bad">{t('Expired')}</span>
                      ) : n <= 7 ? (
                        <button
                          type="button"
                          className="renew-tag green-renew-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setECustomerId(en.customerId);
                            setEMachineId(en.machineId);
                            setIsEntryModalOpen(true);
                            setActivePage('entry');
                          }}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12A9 9 0 0 1 18.5 5.8L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/></svg>
                          <span>{t('Renew')}</span>
                        </button>
                      ) : (
                        <span className="tag ok">{t('Active')}</span>
                      );

                      return (
                        <tr
                          key={en.id}
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            setECustomerId(en.customerId);
                            setEMachineId(en.machineId);
                            setIsEntryModalOpen(true);
                            setActivePage('entry');
                          }}
                        >
                          <td>{c?.name || '—'}</td>
                          <td>{m?.machineNo || '—'}</td>
                          <td>{en.date}</td>
                          <td>{isBn ? bnd(en.days) : en.days} {t('Days')}</td>
                          <td>{en.expiry}</td>
                          <td>{statusTag}</td>
                          <td>
                            <button
                              className="btn ghost sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (m && c) {
                                  openPrintWindow('Machine Renewal Report', renderReportTableHtml([{ m, c, e: en }]));
                                }
                              }}
                            >
                              PDF
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 2. CUSTOMERS PAGE */}
        <section className={`page ${activePage === 'customers' ? 'active' : ''}`} id="customers">
          <div className="panel addcust-trigger">
            <button
              type="button"
              className="addcust-btn"
              onClick={() => {
                setCustomerEditId(null);
                setCName('');
                setCCompany('');
                setCPhone('');
                setCAddress('');
                setIsCustomerModalOpen(true);
              }}
              aria-label="Add customer"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="8" r="4"/><path d="M2 20c1-4 4-6 8-6s7 2 8 6"/><path d="M19 8v6M16 11h6"/></svg>
              <span>{t('Add customer')}</span>
            </button>
          </div>

          {/* Customer Modal */}
          {isCustomerModalOpen && (
            <div className="modalback show" onClick={(e) => { if (e.target === e.currentTarget) setIsCustomerModalOpen(false); }}>
              <div className="modal">
                <div className="panelhead">
                  <div><h2>{customerEditId ? t('Edit') : t('Add customer')}</h2></div>
                  <button type="button" className="btn ghost sm" onClick={() => setIsCustomerModalOpen(false)}>✕</button>
                </div>
                <form onSubmit={handleSaveCustomer}>
                  <div className="formgrid">
                    <div className="field">
                      <label>{t('Customer Name *')}</label>
                      <input value={cName} onChange={(e) => setCName(e.target.value)} required />
                    </div>
                    <div className="field">
                      <label>{t('Mobile Number *')}</label>
                      <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} type="tel" required placeholder="01XXXXXXXXX" />
                    </div>
                    <div className="field">
                      <label>{t('Company Name')}</label>
                      <input value={cCompany} onChange={(e) => setCCompany(e.target.value)} />
                    </div>
                    <div className="field full">
                      <label>{t('Address')}</label>
                      <textarea value={cAddress} onChange={(e) => setCAddress(e.target.value)} style={{ minHeight: '44px' }} />
                    </div>
                  </div>
                  <div className="rowactions">
                    <button className="btn" type="submit">{t('Save Customer')}</button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() => {
                        setCName('');
                        setCCompany('');
                        setCPhone('');
                        setCAddress('');
                      }}
                    >
                      {t('Clear')}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Customer Directory */}
          <div className="panel">
            <div className="panelhead">
              <div><h2>{t('Customer Directory')}</h2></div>
            </div>
            <div className="toolbar">
              <input
                placeholder={t('Search by name, mobile or address')}
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
              />
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Name')}</th>
                    <th>{t('Mobile')}</th>
                    <th>{t('Machine')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dbState.customers.filter(c =>
                    `${c.name} ${c.company || ''} ${c.phone} ${c.address || ''}`.toLowerCase().includes(customerSearch.toLowerCase())
                  ).length === 0 ? (
                    <tr><td colSpan={4} className="empty">{t('No customers found')}</td></tr>
                  ) : (
                    dbState.customers
                      .filter(c => `${c.name} ${c.company || ''} ${c.phone} ${c.address || ''}`.toLowerCase().includes(customerSearch.toLowerCase()))
                      .map(c => {
                        const mCount = dbState.machines.filter(m => m.customerId === c.id).length;
                        return (
                          <tr
                            key={c.id}
                            style={{ cursor: 'pointer' }}
                            onClick={() => {
                              setDetailCustomerId(c.id);
                              setSelectedMachineIds([]);
                            }}
                          >
                            <td>{c.name}</td>
                            <td>{c.phone}</td>
                            <td>{isBn ? bnd(mCount) : mCount}</td>
                            <td>
                              <button
                                className="btn ghost sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditCustomer(c.id);
                                }}
                              >
                                {t('Edit')}
                              </button>{' '}
                              <button
                                className="btn red sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteCustomer(c.id);
                                }}
                              >
                                {t('Delete')}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Customer Details Panel */}
          {detailCustomerId && getCustomer(detailCustomerId) && (
            <div className="panel" id="customerDetail">
              <div className="panelhead">
                <div>
                  <h2>{getCustomer(detailCustomerId)?.name}</h2>
                  <div className="hint">
                    {getCustomer(detailCustomerId)?.company ? `${getCustomer(detailCustomerId)?.company} • ` : ''}
                    {getCustomer(detailCustomerId)?.phone} • {getCustomer(detailCustomerId)?.address || t('No address on file')} • {dbState.machines.filter(m => m.customerId === detailCustomerId).length} {t('machines')}
                  </div>
                </div>
                <div className="rowactions no-print">
                  <button
                    className="btn ghost sm"
                    onClick={() => {
                      const custMachs = dbState.machines.filter(m => m.customerId === detailCustomerId);
                      if (selectedMachineIds.length === custMachs.length) {
                        setSelectedMachineIds([]);
                      } else {
                        setSelectedMachineIds(custMachs.map(m => m.id));
                      }
                    }}
                  >
                    {t('Select all')}
                  </button>
                  <button
                    className="btn green sm"
                    onClick={() => {
                      const c = getCustomer(detailCustomerId);
                      if (!c) return;
                      const selected = dbState.machines.filter(m => m.customerId === detailCustomerId && selectedMachineIds.includes(m.id));
                      if (selected.length === 0) {
                        showToast('Select at least one machine to export');
                        return;
                      }
                      const rows = selected.map(m => ({ m, c, e: getCurrentEntry(m.id) }));
                      const topInfo = `<p>${c.company ? `Company: ${esc(c.company)} | ` : ''}Customer: ${esc(c.name)} | Mobile: ${esc(c.phone)} | Address: ${esc(c.address)}</p>`;
                      openPrintWindow(`Selected Machine Renewal Report — ${c.name}`, topInfo + renderReportTableHtml(rows));
                    }}
                  >
                    {t('Selected PDF')}{selectedMachineIds.length > 0 ? ` (${selectedMachineIds.length})` : ''}
                  </button>
                  <button
                    className="btn ghost sm"
                    onClick={() => {
                      const c = getCustomer(detailCustomerId);
                      if (!c) return;
                      const allMachs = dbState.machines.filter(m => m.customerId === detailCustomerId);
                      const rows = allMachs.map(m => ({ m, c, e: getCurrentEntry(m.id) }));
                      const topInfo = `<p>${c.company ? `Company: ${esc(c.company)} | ` : ''}Customer: ${esc(c.name)} | Mobile: ${esc(c.phone)} | Address: ${esc(c.address)}</p>`;
                      openPrintWindow(`Customer Machine Report — ${c.name}`, topInfo + renderReportTableHtml(rows));
                    }}
                  >
                    {t('Customer PDF')}
                  </button>
                  <button
                    className="btn ghost sm"
                    onClick={() => setDetailCustomerId(null)}
                  >
                    {t('Close')}
                  </button>
                </div>
              </div>

              {/* Machine Cards Grid */}
              <div className="machinecards">
                {dbState.machines.filter(m => m.customerId === detailCustomerId).length === 0 ? (
                  <div className="empty">{t('This customer has no machines.')}</div>
                ) : (
                  dbState.machines.filter(m => m.customerId === detailCustomerId).map((m, i) => {
                    const en = getCurrentEntry(m.id);
                    const n = en ? remaining(en.expiry) : null;
                    const isChecked = selectedMachineIds.includes(m.id);
                    return (
                      <div className="machinebox" key={m.id}>
                        <div className="mhead">
                          <h3>
                            <span className="mserial">{i + 1}</span>
                            <span>Machine {m.machineNo} • {m.model || 'Model N/A'}</span>
                          </h3>
                          <label className="msel no-print">
                            <input
                              type="checkbox"
                              className="mcheck"
                              checked={isChecked}
                              onChange={() => {
                                setSelectedMachineIds(prev =>
                                  prev.includes(m.id) ? prev.filter(x => x !== m.id) : [...prev, m.id]
                                );
                              }}
                            />
                            <span>{t('Select')}</span>
                          </label>
                        </div>
                        <p>
                          Main Board ID: <b>{m.board || t('Not set')}</b>
                          {m.board && (
                            <button className="copybtn" title="Copy" onClick={(e) => handleCopy(m.board, e)}>
                              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                            </button>
                          )}
                        </p>
                        <p>
                          {t('Machine password:')} <b>{m.password || t('Not set')}</b>
                          {m.password && (
                            <button className="copybtn" title="Copy" onClick={(e) => handleCopy(m.password, e)}>
                              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                            </button>
                          )}
                        </p>
                        <p>
                          {t('Expires:')} <b>{en ? en.expiry : t('Not set')}</b>
                        </p>
                        <p>
                          {t('Remaining:')} <b>{en ? (n! < 0 ? t(`${Math.abs(n!)} days overdue`) : n === 0 ? t('Expires today') : t(`${n} days left`)) : '—'}</b>
                        </p>
                        <div className="rowactions no-print">
                          <button
                            className="btn sm"
                            onClick={() => {
                              setECustomerId(detailCustomerId);
                              setEMachineId(m.id);
                              setIsEntryModalOpen(true);
                              setActivePage('entry');
                            }}
                          >
                            {t('Renew / Entry')}
                          </button>
                          {en && (
                            <button
                              className="btn ghost sm"
                              onClick={() => handleEditEntry(en.id)}
                            >
                              {t('Edit')}
                            </button>
                          )}
                          <button
                            className="btn ghost sm"
                            onClick={() => handleEditMachine(m.id)}
                          >
                            {t('Edit Machine')}
                          </button>
                          <button
                            className="btn red sm"
                            onClick={() => handleDeleteMachine(m.id)}
                          >
                            {t('Delete')}
                          </button>
                          <button
                            className="btn ghost sm"
                            onClick={() => {
                              const c = getCustomer(detailCustomerId);
                              if (c) {
                                openPrintWindow('Machine Renewal Report', renderReportTableHtml([{ m, c, e: en }]));
                              }
                            }}
                          >
                            {t('Machine PDF')}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </section>

        {/* 3. MACHINES PAGE */}
        <section className={`page ${activePage === 'machines' ? 'active' : ''}`} id="machines">
          <div className="panel addcust-trigger">
            <button
              type="button"
              className="addcust-btn"
              onClick={() => {
                setMachineEditId(null);
                setMCustomerId(dbState.customers[0]?.id || '');
                setMNumber('');
                setMModel('');
                setMBoard('');
                setMPassword('');
                setIsMachineModalOpen(true);
              }}
              aria-label="Add machine"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h4M7 14h10"/><path d="M19 2v5M16.5 4.5h5"/></svg>
              <span>{t('Add machine')}</span>
            </button>
          </div>

          {/* Machine Modal */}
          {isMachineModalOpen && (
            <div className="modalback show" onClick={(e) => { if (e.target === e.currentTarget) setIsMachineModalOpen(false); }}>
              <div className="modal entrymodal">
                <div className="panelhead">
                  <div><h2>{machineEditId ? t('Edit Machine') : t('Add machine')}</h2></div>
                  <button type="button" className="btn ghost sm" onClick={() => setIsMachineModalOpen(false)}>✕</button>
                </div>
                <form onSubmit={handleSaveMachine}>
                  <div className="formgrid">
                    <div className="field">
                      <label>{t('Select customer *')}</label>
                      <select value={mCustomerId} onChange={(e) => setMCustomerId(e.target.value)} required>
                        <option value="">{t('Select customer')}</option>
                        {dbState.customers.map(c => (
                          <option key={c.id} value={c.id}>{c.name} • {c.phone}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>{t('Machine No *')}</label>
                      <input
                        value={mNumber}
                        onChange={(e) => setMNumber(e.target.value)}
                        style={{ maxWidth: '180px' }}
                        required
                        placeholder={t('Enter machine number')}
                      />
                    </div>
                    <div className="field">
                      <label>{t('Machine Model *')}</label>
                      <input
                        value={mModel}
                        onChange={(e) => setMModel(e.target.value)}
                        required
                        placeholder={t('Enter machine model')}
                      />
                    </div>
                    <div className="field">
                      <label>{t('Main Board ID *')}</label>
                      <input
                        value={mBoard}
                        onChange={(e) => setMBoard(e.target.value)}
                        required
                        placeholder={t('Enter main board ID')}
                      />
                    </div>
                    <div className="field">
                      <label>{t('Machine Password')}</label>
                      <input
                        value={mPassword}
                        onChange={(e) => setMPassword(e.target.value)}
                        placeholder={t('Enter machine password')}
                      />
                    </div>
                  </div>
                  <div className="rowactions">
                    <button className="btn" type="submit">
                      {machineEditId ? t('Machine updated') : t('Save Machine')}
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() => {
                        setMNumber('');
                        setMModel('');
                        setMBoard('');
                        setMPassword('');
                      }}
                    >
                      {t('Clear')}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Machine List */}
          <div className="panel">
            <div className="panelhead">
              <div><h2>{t('Machine list')}</h2></div>
            </div>
            <div className="toolbar">
              <input
                placeholder={t('Search customer, machine number or model')}
                value={machineSearch}
                onChange={(e) => setMachineSearch(e.target.value)}
              />
              <select
                value={machineCustomerFilter}
                onChange={(e) => setMachineCustomerFilter(e.target.value)}
              >
                <option value="">{t('All customers')}</option>
                {dbState.customers.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Customer')}</th>
                    <th>{t('Machine number')}</th>
                    <th>{t('Model')}</th>
                    <th>{t('Main Board ID')}</th>
                    <th>{t('Expires')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dbState.machines.filter(m => {
                    const c = getCustomer(m.customerId);
                    const q = machineSearch.toLowerCase();
                    const matchQuery = `${c?.name || ''} ${m.machineNo} ${m.model || ''}`.toLowerCase().includes(q);
                    const matchFilter = !machineCustomerFilter || m.customerId === machineCustomerFilter;
                    return matchQuery && matchFilter;
                  }).length === 0 ? (
                    <tr><td colSpan={6} className="empty">{t('No machines found')}</td></tr>
                  ) : (
                    dbState.machines
                      .filter(m => {
                        const c = getCustomer(m.customerId);
                        const q = machineSearch.toLowerCase();
                        const matchQuery = `${c?.name || ''} ${m.machineNo} ${m.model || ''}`.toLowerCase().includes(q);
                        const matchFilter = !machineCustomerFilter || m.customerId === machineCustomerFilter;
                        return matchQuery && matchFilter;
                      })
                      .map(m => {
                        const c = getCustomer(m.customerId);
                        const en = getCurrentEntry(m.id);
                        const n = en ? remaining(en.expiry) : null;
                        return (
                          <tr key={m.id}>
                            <td>{c?.name || ''}</td>
                            <td>{m.machineNo}</td>
                            <td>{m.model || ''}</td>
                            <td>{m.board || t('No renewal yet')}</td>
                            <td>
                              {en ? en.expiry : '—'}
                              {en && (
                                <div className="mdays">
                                  {n! < 0 ? t(`${Math.abs(n!)} days overdue`) : n === 0 ? t('Expires today') : t(`${n} days left`)}
                                </div>
                              )}
                            </td>
                            <td>
                              <button
                                className="btn ghost sm"
                                onClick={() => handleEditMachine(m.id)}
                              >
                                {t('Edit')}
                              </button>{' '}
                              <button
                                className="btn red sm"
                                onClick={() => handleDeleteMachine(m.id)}
                              >
                                {t('Delete')}
                              </button>{' '}
                              <button
                                className="btn ghost sm"
                                onClick={() => {
                                  if (c) {
                                    openPrintWindow('Machine Renewal Report', renderReportTableHtml([{ m, c, e: en }]));
                                  }
                                }}
                              >
                                PDF
                              </button>
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 4. ENTRY (RENEWAL) PAGE */}
        <section className={`page ${activePage === 'entry' ? 'active' : ''}`} id="entry">
          <div className="panel addcust-trigger">
            <button
              type="button"
              className="addcust-btn"
              onClick={() => {
                setEntryEditId(null);
                setECustomerId(dbState.customers[0]?.id || '');
                const firstMach = dbState.machines.find(m => m.customerId === (dbState.customers[0]?.id || ''));
                setEMachineId(firstMach?.id || '');
                setEPassword('');
                setEDays(30);
                setEDate(isoToday());
                setEExpiry(addDays(isoToday(), 30));
                setENote('');
                setIsEntryModalOpen(true);
              }}
              aria-label="New entry"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12A9 9 0 0 1 18.5 5.8L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/></svg>
              <span>{t('New entry')}</span>
            </button>
          </div>

          {/* Entry Modal */}
          {isEntryModalOpen && (
            <div className="modalback show" onClick={(e) => { if (e.target === e.currentTarget) setIsEntryModalOpen(false); }}>
              <div className="modal entrymodal">
                <div className="panelhead">
                  <div><h2>{entryEditId ? t('Edit') : t('New entry')}</h2></div>
                  <button type="button" className="btn ghost sm" onClick={() => setIsEntryModalOpen(false)}>✕</button>
                </div>
                <form onSubmit={handleSaveEntry}>
                  <div className="formgrid">
                    <div className="field">
                      <label>{t('Customer Select *')}</label>
                      <select
                        value={eCustomerId}
                        onChange={(e) => {
                          const cid = e.target.value;
                          setECustomerId(cid);
                          const firstMach = dbState.machines.find(m => m.customerId === cid);
                          setEMachineId(firstMach?.id || '');
                        }}
                        required
                      >
                        <option value="">{t('Select customer')}</option>
                        {dbState.customers.map(c => (
                          <option key={c.id} value={c.id}>{c.name} • {c.phone}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>{t('Machine Select *')}</label>
                      <select
                        value={eMachineId}
                        onChange={(e) => setEMachineId(e.target.value)}
                        required
                      >
                        <option value="">{eCustomerId ? t('Select machine') : t('Select a customer first')}</option>
                        {dbState.machines.filter(m => m.customerId === eCustomerId).map(m => (
                          <option key={m.id} value={m.id}>{m.machineNo} • {m.model || 'Model N/A'}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>{t('Machine No')}</label>
                      <input value={getMachine(eMachineId)?.machineNo || ''} readOnly />
                    </div>
                    <div className="field">
                      <label>{t('New machine password *')}</label>
                      <input
                        value={ePassword}
                        onChange={(e) => setEPassword(e.target.value)}
                        required
                        placeholder={t('Enter new password')}
                      />
                    </div>
                    <div className="field">
                      <label>{t('Term (days) *')}</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={eDays}
                        onChange={(e) => {
                          const d = e.target.value;
                          setEDays(d);
                          if (eDate && Number(d) > 0) {
                            setEExpiry(addDays(eDate, d));
                          }
                        }}
                        required
                        placeholder="e.g. 30"
                      />
                    </div>
                    <div className="field">
                      <label>{t('Entry Date')}</label>
                      <input
                        type="date"
                        value={eDate}
                        onChange={(e) => {
                          const dt = e.target.value;
                          setEDate(dt);
                          if (dt && Number(eDays) > 0) {
                            setEExpiry(addDays(dt, eDays));
                          }
                        }}
                        required
                      />
                    </div>
                    <div className="field">
                      <label>{t('Expiry Date (Automatic)')}</label>
                      <input value={eExpiry} readOnly />
                    </div>
                    <div className="field">
                      <label>{t('Note')}</label>
                      <input
                        value={eNote}
                        onChange={(e) => setENote(e.target.value)}
                        placeholder={t('Payment / renewal note')}
                      />
                    </div>
                  </div>
                  <div className="rowactions">
                    <button className="btn" type="submit">{t('Save Renewal Entry')}</button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() => {
                        setEPassword('');
                        setENote('');
                      }}
                    >
                      {t('Clear')}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Renewal History */}
          <div className="panel">
            <div className="panelhead">
              <div><h2>{t('Renewal History')}</h2></div>
            </div>
            <div className="toolbar">
              <input
                placeholder={t('Search customer or machine')}
                value={entrySearch}
                onChange={(e) => setEntrySearch(e.target.value)}
              />
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Customer')}</th>
                    <th>{t('Machine')}</th>
                    <th>{t('Entry Date')}</th>
                    <th>{t('Days')}</th>
                    <th>{t('Expiry Date')}</th>
                    <th>{t('Days left')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dbState.entries.filter(en => {
                    const c = getCustomer(en.customerId);
                    const m = getMachine(en.machineId);
                    const q = entrySearch.toLowerCase();
                    return `${c?.name || ''} ${m?.machineNo || ''} ${en.board}`.toLowerCase().includes(q);
                  }).length === 0 ? (
                    <tr><td colSpan={7} className="empty">{t('No entries')}</td></tr>
                  ) : (
                    [...dbState.entries]
                      .sort((a, b) => remaining(a.expiry) - remaining(b.expiry))
                      .filter(en => {
                        const c = getCustomer(en.customerId);
                        const m = getMachine(en.machineId);
                        const q = entrySearch.toLowerCase();
                        return `${c?.name || ''} ${m?.machineNo || ''} ${en.board}`.toLowerCase().includes(q);
                      })
                      .map(en => {
                        const c = getCustomer(en.customerId);
                        const m = getMachine(en.machineId);
                        const n = remaining(en.expiry);
                        return (
                          <tr key={en.id}>
                            <td>{c?.name || ''}</td>
                            <td>{m?.machineNo || ''}</td>
                            <td>{en.date}</td>
                            <td>{isBn ? bnd(en.days) : en.days}</td>
                            <td>{en.expiry}</td>
                            <td>{n < 0 ? t(`${Math.abs(n)} days overdue`) : n === 0 ? t('Expires today') : t(`${n} days left`)}</td>
                            <td>
                              <button
                                className="btn ghost sm"
                                onClick={() => handleEditEntry(en.id)}
                              >
                                {t('Edit')}
                              </button>{' '}
                              <button
                                className="btn red sm"
                                onClick={() => handleDeleteEntry(en.id)}
                              >
                                {t('Delete')}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 5. REPORTS PAGE */}
        <section className={`page ${activePage === 'reports' ? 'active' : ''}`} id="reports">
          <div className="panel">
            <div className="panelhead">
              <div><h2>{t('PDF & Reports')}</h2></div>
              <button
                className="btn"
                onClick={() => {
                  const selected = activeEntriesList.filter(x => reportCheckedMachines.includes(x.m.id));
                  if (selected.length === 0) {
                    showToast('Select at least one machine to export');
                    return;
                  }
                  openPrintWindow('Selected Machine Renewal Report', renderReportTableHtml(selected));
                }}
              >
                {t('Selected PDF / Print')}
              </button>
            </div>

            {/* Filter toolbar */}
            <div className="toolbar rfilters">
              <div className="rcombo" id="rCombo">
                <div
                  className="rcbox"
                  onClick={() => setIsRcMenuOpen(prev => !prev)}
                >
                  <span id="rcChips">
                    {rCustomer && getCustomer(rCustomer) && (
                      <span className="rcchip">
                        <i>{getCustomer(rCustomer)?.name}</i>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRCustomer('');
                          }}
                        >
                          ×
                        </button>
                      </span>
                    )}
                    {rMachine && getMachine(rMachine) && (
                      <span className="rcchip">
                        <i>{getMachine(rMachine)?.machineNo}</i>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRMachine('');
                          }}
                        >
                          ×
                        </button>
                      </span>
                    )}
                  </span>
                  <input
                    value={reportSearch}
                    onChange={(e) => {
                      setReportSearch(e.target.value);
                      setIsRcMenuOpen(true);
                    }}
                    onFocus={() => setIsRcMenuOpen(true)}
                    placeholder={t('Search customer or machine')}
                  />
                  <button type="button" className="rcarrow" aria-label="Toggle list">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6"/></svg>
                  </button>
                </div>

                {isRcMenuOpen && (
                  <div className="rcmenu open">
                    <div className="rcgroup">{t('Customers')}</div>
                    {dbState.customers.map(c => (
                      <div
                        key={c.id}
                        className={`rcitem ${rCustomer === c.id ? 'sel' : ''}`}
                        onClick={() => {
                          setRCustomer(c.id);
                          setReportSearch('');
                          setIsRcMenuOpen(false);
                        }}
                      >
                        <b>{c.name}</b>
                        <span>{c.phone}</span>
                      </div>
                    ))}
                    <div className="rcgroup">{t('Machines')}</div>
                    {dbState.machines.map(m => (
                      <div
                        key={m.id}
                        className={`rcitem ${rMachine === m.id ? 'sel' : ''}`}
                        onClick={() => {
                          setRMachine(m.id);
                          setReportSearch('');
                          setIsRcMenuOpen(false);
                        }}
                      >
                        <b>{m.machineNo} {m.model ? `• ${m.model}` : ''}</b>
                        <span>{getCustomer(m.customerId)?.name || ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="rdate">
                <span>{t('From')}</span>
                <input type="date" value={rFrom} onChange={(e) => setRFrom(e.target.value)} />
              </label>
              <label className="rdate">
                <span>{t('To')}</span>
                <input type="date" value={rTo} onChange={(e) => setRTo(e.target.value)} />
              </label>

              <button
                className="btn ghost sm"
                onClick={() => setReportCheckedMachines(filteredReportItems.map(x => x.m.id))}
              >
                {t('Select all')}
              </button>
              <button
                className="btn ghost sm"
                onClick={() => setReportCheckedMachines([])}
              >
                {t('Clear selection')}
              </button>
              <button
                className="btn green sm"
                onClick={() => {
                  if (filteredReportItems.length === 0) {
                    showToast('No renewal entries');
                    return;
                  }
                  const range = rFrom || rTo ? ` (${rFrom || '…'} to ${rTo || '…'})` : '';
                  openPrintWindow(`Machine Renewal Report${range}`, renderReportTableHtml(filteredReportItems));
                }}
              >
                {t('PDF / Print')}
              </button>
            </div>

            {/* Reports Table */}
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Select')}</th>
                    <th>{t('Customer')}</th>
                    <th>{t('Machine no.')}</th>
                    <th>{t('Model')}</th>
                    <th>{t('Main Board ID')}</th>
                    <th>{t('Entry Date')}</th>
                    <th>{t('Expiry Date')}</th>
                    <th>{t('Days left')}</th>
                    <th>PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReportItems.length === 0 ? (
                    <tr><td colSpan={9} className="empty">{t('No renewal entries')}</td></tr>
                  ) : (
                    filteredReportItems.map(x => {
                      const isChecked = reportCheckedMachines.includes(x.m.id);
                      const n = remaining(x.e.expiry);
                      return (
                        <tr key={x.m.id}>
                          <td>
                            <input
                              type="checkbox"
                              className="checkbox reportcheck"
                              checked={isChecked}
                              onChange={() => {
                                setReportCheckedMachines(prev =>
                                  prev.includes(x.m.id) ? prev.filter(id => id !== x.m.id) : [...prev, x.m.id]
                                );
                              }}
                            />
                          </td>
                          <td>{x.c.name}</td>
                          <td>{x.m.machineNo}</td>
                          <td>{x.m.model || ''}</td>
                          <td>{x.e.board || x.m.board || ''}</td>
                          <td>{x.e.date}</td>
                          <td>{x.e.expiry}</td>
                          <td>{n < 0 ? t(`${Math.abs(n)} days overdue`) : n === 0 ? t('Expires today') : t(`${n} days left`)}</td>
                          <td>
                            <button
                              className="btn ghost sm"
                              onClick={() => openPrintWindow('Machine Renewal Report', renderReportTableHtml([x]))}
                            >
                              PDF
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 6. SETTINGS PAGE */}
        <section className={`page ${activePage === 'settings' ? 'active' : ''}`} id="settings">
          <div className="panel">
            <div className="panelhead">
              <div><h2>{t('Management')}</h2></div>
            </div>
            <div className="rowactions">
              <button
                className="btn ghost"
                type="button"
                onClick={() => setActivePage('recycle')}
              >
                {t('Recycle Bin')}
              </button>
            </div>
          </div>

          {/* Language Selection */}
          <div className="panel">
            <h2>{t('Language / ভাষা')}</h2>
            <div className="formgrid">
              <div className="field">
                <label>{t('Select language / ভাষা নির্বাচন করুন')}</label>
                <select
                  value={dbState.settings?.lang || 'en'}
                  onChange={(e) => handleLanguageChange(e.target.value as 'en' | 'bn')}
                >
                  <option value="en">English</option>
                  <option value="bn">বাংলা (Bengali)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Google Drive & Live Cloud Sync Configuration */}
          <div className="panel">
            <h2>{t('Google Drive Backup & Sync')}</h2>
            <div style={{ marginTop: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px', marginBottom: '16px' }}>
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 800 }}>
                    {currentUser ? `Connected: ${currentUser.email}` : 'Not connected to Google'}
                  </div>
                  <div className="hint">
                    {currentUser
                      ? 'Live real-time sync with Firebase and automatic backup to Google Drive is active.'
                      : 'Sign in to sync your data live across devices and enable automatic Google Drive backups.'}
                  </div>
                </div>
                {currentUser ? (
                  <button className="btn ghost sm" onClick={handleGoogleSignOut}>
                    {t('Sign Out')}
                  </button>
                ) : (
                  <button className="gsi-material-button" onClick={handleGoogleSignIn}>
                    <div className="gsi-material-button-state"></div>
                    <div className="gsi-material-button-content-wrapper">
                      <div className="gsi-material-button-icon">
                        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                          <path fill="none" d="M0 0h48v48H0z"></path>
                        </svg>
                      </div>
                      <span className="gsi-material-button-contents">{t('Sign in with Google')}</span>
                    </div>
                  </button>
                )}
              </div>
              {authError && !currentUser && (
                <div style={{ marginBottom: '12px', padding: '10px 14px', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b42318', fontSize: '13.5px' }}>
                  {authError}
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
                <button
                  type="button"
                  className="btn green"
                  onClick={handleManualDriveBackup}
                  disabled={isBackingUpDrive}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                  <span>{isBackingUpDrive ? 'Backing up...' : t('Backup to Google Drive')}</span>
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={handleOpenDriveRestore}
                >
                  {t('Restore from Google Drive')}
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 0' }}>
                <input
                  type="checkbox"
                  id="autoDriveCheck"
                  className="checkbox"
                  checked={!!dbState.settings?.autoBackupDrive}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDbState(prev => ({
                      ...prev,
                      settings: { ...prev.settings, autoBackupDrive: checked },
                    }));
                    if (currentUser) {
                      setDoc(doc(db, 'settings', 'config'), { autoBackupDrive: checked }, { merge: true });
                    }
                    showToast(checked ? 'Automatic Google Drive backup enabled' : 'Automatic backup disabled');
                  }}
                />
                <label htmlFor="autoDriveCheck" style={{ cursor: 'pointer' }}>
                  {t('Automatic Drive Backup')} (automatically saves snapshots to Google Drive on data changes)
                </label>
              </div>

              {dbState.settings?.lastDriveBackupTime && (
                <div className="hint">
                  Last backup uploaded: <b>{dbState.settings.lastDriveBackupFile}</b> at {dbState.settings.lastDriveBackupTime}
                </div>
              )}
            </div>
          </div>

          {/* Company Settings Form */}
          <div className="panel">
            <h2>{t('Company Settings')}</h2>
            <form onSubmit={handleSaveCompanySettings}>
              <div className="formgrid">
                <div className="field">
                  <label>{t('Company Name')}</label>
                  <input value={sName} onChange={(e) => setSName(e.target.value)} />
                </div>
                <div className="field">
                  <label>{t('Phone')}</label>
                  <input value={sPhone} onChange={(e) => setSPhone(e.target.value)} />
                </div>
                <div className="field full">
                  <label>{t('Address')}</label>
                  <textarea value={sAddress} onChange={(e) => setSAddress(e.target.value)} style={{ minHeight: '44px' }} />
                </div>
                <div className="field full">
                  <label>{t('Other Details')}</label>
                  <textarea value={sOther} onChange={(e) => setSOther(e.target.value)} />
                </div>
              </div>
              <div className="rowactions">
                <button className="btn" type="submit">{t('Save Company Details')}</button>
              </div>
            </form>
          </div>

          {/* Security Password Form */}
          <div className="panel">
            <h2>{t('Security Password')}</h2>
            <form onSubmit={handleChangeAdminPassword}>
              <div className="formgrid">
                <div className="field">
                  <label>{t('Current admin password')}</label>
                  <input
                    type="password"
                    value={oldAdminPass}
                    onChange={(e) => setOldAdminPass(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>{t('New admin password')}</label>
                  <input
                    type="password"
                    minLength={4}
                    value={newAdminPass}
                    onChange={(e) => setNewAdminPass(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>{t('Confirm new password')}</label>
                  <input
                    type="password"
                    minLength={4}
                    value={confirmAdminPass}
                    onChange={(e) => setConfirmAdminPass(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="rowactions">
                <button className="btn" type="submit">{t('Change Admin Password')}</button>
              </div>
            </form>
          </div>

          {/* Local Backup & Restore */}
          <div className="panel">
            <h2>{t('Backup & Restore')} (Offline / JSON)</h2>
            <div className="rowactions">
              <button className="btn green" type="button" onClick={handleDownloadLocalBackup}>
                {t('Download Backup')}
              </button>
              <label className="btn ghost" htmlFor="restoreInput" style={{ cursor: 'pointer' }}>
                {t('Restore Backup')}
              </label>
              <input
                id="restoreInput"
                type="file"
                accept=".json,application/json"
                hidden
                onChange={handleRestoreLocalFile}
              />
            </div>
          </div>
        </section>

        {/* 7. RECYCLE BIN PAGE */}
        <section className={`page ${activePage === 'recycle' ? 'active' : ''}`} id="recycle">
          <div className="panel">
            <div className="panelhead">
              <div><h2>{t('Recycle Bin')}</h2></div>
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Type')}</th>
                    <th>{t('Details')}</th>
                    <th>{t('Deleted At')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dbState.trash.length === 0 ? (
                    <tr><td colSpan={4} className="empty">{t('The recycle bin is empty')}</td></tr>
                  ) : (
                    dbState.trash.map(tr => (
                      <tr key={tr.id}>
                        <td>{tr.type}</td>
                        <td>{tr.label}</td>
                        <td>{tr.deleted}</td>
                        <td>
                          <button
                            className="btn green sm"
                            onClick={() => handleRestoreTrash(tr.id)}
                          >
                            {t('Restore')}
                          </button>{' '}
                          <button
                            className="btn red sm"
                            onClick={() => handlePermanentDelete(tr.id)}
                          >
                            {t('Delete Forever')}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 8. GOOGLE DRIVE BACKUPS MODAL */}
        {isDriveModalOpen && (
          <div className="modalback show" onClick={(e) => { if (e.target === e.currentTarget) setIsDriveModalOpen(false); }}>
            <div className="modal entrymodal">
              <div className="panelhead">
                <div>
                  <h2>{t('Restore from Google Drive')}</h2>
                  <div className="hint">Select a backup file stored in your Google Drive</div>
                </div>
                <button type="button" className="btn ghost sm" onClick={() => setIsDriveModalOpen(false)}>✕</button>
              </div>

              {isRestoringDrive ? (
                <div className="empty">Restoring backup from Google Drive...</div>
              ) : driveBackups.length === 0 ? (
                <div className="empty">No backup files found on your Google Drive yet. Click "Backup to Google Drive" to create one.</div>
              ) : (
                <div className="tablewrap" style={{ maxHeight: '350px', overflowY: 'auto' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Filename</th>
                        <th>Created</th>
                        <th>Size</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {driveBackups.map(file => (
                        <tr key={file.id}>
                          <td><b>{file.name}</b></td>
                          <td>{new Date(file.createdTime).toLocaleString()}</td>
                          <td>{file.size}</td>
                          <td>
                            <button
                              className="btn green sm"
                              onClick={() => handleSelectDriveBackupToRestore(file)}
                            >
                              {t('Restore')}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="rowactions" style={{ marginTop: '16px' }}>
                <button className="btn ghost" onClick={() => setIsDriveModalOpen(false)}>
                  {t('Close')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 9. PRINT / PDF AREA */}
        {printData.isOpen && (
          <section id="printArea" className="pview">
            <div className="no-print" style={{ display: 'flex', gap: '8px', marginBottom: '14px', alignItems: 'center' }}>
              <button
                type="button"
                id="printClose"
                className="btn ghost sm"
                onClick={closePrintWindow}
              >
                ← {t('Close')}
              </button>
              <button
                type="button"
                className="btn green sm"
                onClick={() => window.print()}
              >
                {t('PDF / Print')}
              </button>
            </div>

            <div className="phead">
              <div className="pco">
                <div className="pcoName" id="printCompanyName">
                  {dbState.settings?.name || 'StitchCare'}
                </div>
                <div className="pcoInfo" id="printCompany">
                  {dbState.settings?.address && <div>{dbState.settings.address}</div>}
                  {dbState.settings?.phone && <div>Phone: {dbState.settings.phone}</div>}
                  {dbState.settings?.other && <div>{dbState.settings.other}</div>}
                </div>
              </div>
              <div className="prt">
                <h2 id="printTitle">{printData.title}</h2>
                <div className="pdate" id="printDate">{isoToday()}</div>
              </div>
            </div>
            <div id="printContent" dangerouslySetInnerHTML={{ __html: printData.htmlContent }} />
          </section>
        )}
      </main>
    </div>
  );
}

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDoc,
  getDocs,
  writeBatch
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  db,
  auth,
  initAuth,
  ensureFirebaseSession,
  googleSignIn,
  logout,
  getAccessToken,
  setCachedAccessToken,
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
  DriveBackupFile,
  UserAccount,
  UserPermissions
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
  "Sign Out": "সাইন আউট",
  "User Management": "ইউজার ম্যানেজমেন্ট",
  "Add User": "নতুন ইউজার যোগ করুন",
  "Edit User": "ইউজার এডিট",
  "Role": "রোল",
  "Permissions": "পারমিশন",
  "Email": "ইমেইল",
  "User saved successfully": "ইউজার সফলভাবে সেভ হয়েছে",
  "User deleted": "ইউজার মুছে ফেলা হয়েছে",
  "Enter the admin password to edit this user.": "এই ইউজার এডিট করতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "Enter the admin password to delete this user.": "এই ইউজার মুছতে অ্যাডমিন পাসওয়ার্ড দিন।",
  "You do not have permission for this action": "এই কাজটি করার অনুমতি আপনার নেই।",
  "No page access assigned": "আপনার অ্যাকাউন্টে কোনো পেজ ব্যবহারের অনুমতি দেওয়া হয়নি।"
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
      users: [],
      settings: { lang: 'en', autoBackupDrive: true },
      adminPassword: '1234',
    };
  });

  // Auth & Cloud State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const isGoogleConnected = Boolean(currentUser && !currentUser.isAnonymous);
  const [cloudSettingsChecked, setCloudSettingsChecked] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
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

  // User Management State
  const defaultPermissions: UserPermissions = {
    pages: { dashboard: true, customers: true, machines: true, entry: true, reports: true, settings: true },
    actions: { add: true, edit: true, delete: true, pdf: true }
  };
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userEditId, setUserEditId] = useState<string | null>(null);
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uRole, setURole] = useState<string>('Staff');
  const [uPermissions, setUPermissions] = useState<UserPermissions>(defaultPermissions);

  // App Login System State
  const [appUser, setAppUser] = useState<{
    email: string;
    name: string;
    role: string;
    permissions: UserPermissions;
  } | null>(() => {
    try {
      const saved = localStorage.getItem('embroidery_app_session');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return null;
  });

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    if (appUser) {
      localStorage.setItem('embroidery_app_session', JSON.stringify(appUser));
    } else {
      localStorage.removeItem('embroidery_app_session');
    }
  }, [appUser]);

  const effectiveOwnerEmail = (dbState.settings?.ownerEmail || 'itawhid27apk@gmail.com').trim().toLowerCase();
  const effectiveOwnerName = (dbState.settings?.ownerName || 'Admin').trim();
  const configuredDriveEmail = (
    dbState.settings?.driveAccountEmail ||
    dbState.settings?.ownerEmail ||
    effectiveOwnerEmail
  ).trim().toLowerCase();
  const isBackupAccountConfigured = Boolean(
    dbState.settings?.driveAccountEmail ||
    dbState.settings?.ownerEmail ||
    dbState.settings?.lastDriveBackupFile
  );
  const isOwnerConfigured = Boolean(
    dbState.settings?.ownerEmail ||
    (dbState.settings?.adminPassword && dbState.settings.adminPassword !== '1234') ||
    (dbState.adminPassword && dbState.adminPassword !== '1234') ||
    dbState.customers.length > 0 ||
    dbState.users.length > 0
  );

  const isOwnerEmail = useCallback((email?: string | null) => {
    if (!email) return false;
    const em = email.trim().toLowerCase();
    const configuredOwner = (dbState.settings?.ownerEmail || '').trim().toLowerCase();
    if (configuredOwner) {
      if (configuredOwner === 'itawhid27apk@gmail.com' || configuredOwner === 'selcompany99@gmail.com') {
        return em === 'itawhid27apk@gmail.com' || em === 'selcompany99@gmail.com';
      }
      return em === configuredOwner;
    }
    return em === 'itawhid27apk@gmail.com' || em === 'selcompany99@gmail.com';
  }, [dbState.settings?.ownerEmail]);

  const handleAppLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginLoading) return;
    setLoginError(null);
    const em = loginEmail.trim().toLowerCase();
    const pw = loginPassword.trim();

    if (!em || !pw) {
      setLoginError('Invalid Gmail or Password. Please check and try again.');
      return;
    }

    setLoginLoading(true);
    try {
      let latestSettings = dbState.settings;
      let latestAdminPassword = dbState.settings?.adminPassword || dbState.adminPassword || '1234';
      let latestUsers = dbState.users || [];

      const sessionUser = auth.currentUser || (await ensureFirebaseSession());
      if (sessionUser) {
        try {
          const [settingsSnap, usersSnap] = await Promise.all([
            getDoc(doc(db, 'settings', 'config')),
            getDocs(collection(db, 'users')),
          ]);

          if (settingsSnap.exists()) {
            const sData = settingsSnap.data() as Settings;
            latestSettings = { ...latestSettings, ...sData };
            if (sData.adminPassword) {
              latestAdminPassword = sData.adminPassword;
            }
          }

          const cloudUsers: UserAccount[] = [];
          usersSnap.forEach(d => cloudUsers.push(d.data() as UserAccount));
          latestUsers = cloudUsers;

          setDbState(prev => ({
            ...prev,
            settings: { ...prev.settings, ...latestSettings },
            adminPassword: latestAdminPassword,
            users: cloudUsers,
          }));
          setCloudSettingsChecked(true);
        } catch (cloudErr) {
          console.warn('Cloud credential fetch during login failed, using local state:', cloudErr);
        }
      }

      const configuredOwner = (latestSettings?.ownerEmail || '').trim().toLowerCase();
      const matchesOwnerEmail = configuredOwner
        ? (configuredOwner === 'itawhid27apk@gmail.com' || configuredOwner === 'selcompany99@gmail.com'
            ? em === 'itawhid27apk@gmail.com' || em === 'selcompany99@gmail.com'
            : em === configuredOwner)
        : em === 'itawhid27apk@gmail.com' || em === 'selcompany99@gmail.com';

      if (matchesOwnerEmail && pw === latestAdminPassword) {
        const autoConfigUpdates: Partial<Settings> = {};
        if (!latestSettings?.ownerEmail) autoConfigUpdates.ownerEmail = em;
        if (!latestSettings?.driveAccountEmail) autoConfigUpdates.driveAccountEmail = em;
        if (Object.keys(autoConfigUpdates).length > 0) {
          setDbState(prev => ({
            ...prev,
            settings: { ...prev.settings, ...autoConfigUpdates },
          }));
          if (sessionUser) {
            setDoc(doc(db, 'settings', 'config'), autoConfigUpdates, { merge: true }).catch(() => {});
          }
        }
        const ownerSession = {
          email: em,
          name: (latestSettings?.ownerName || 'Admin').trim(),
          role: 'Admin',
          permissions: defaultPermissions
        };
        setAppUser(ownerSession);
        showToast(isBn ? 'লগইন সফল হয়েছে' : 'Successfully logged in');
        return;
      }

      const foundUser = latestUsers.find(
        u => (u.email || '').trim().toLowerCase() === em && u.password === pw
      );
      if (foundUser) {
        const userSession = {
          email: foundUser.email,
          name: foundUser.name,
          role: foundUser.role,
          permissions: foundUser.permissions || defaultPermissions
        };
        setAppUser(userSession);
        showToast(`Welcome back, ${foundUser.name}!`);
        return;
      }

      if (!sessionUser) {
        setLoginError(
          isBn
            ? 'ক্লাউড সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
            : 'Could not connect to cloud sync. Please check your internet connection and try again.'
        );
      } else {
        setLoginError('Invalid Gmail or Password. Please check and try again.');
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleAppLogout = () => {
    setAppUser(null);
    setLoginEmail('');
    setLoginPassword('');
    setAuthMode('login');
    showToast('Logged out successfully');
  };

  // Forgot Password & Account Setup State
  const [authMode, setAuthMode] = useState<'login' | 'forgot' | 'setup'>('login');
  const [setupName, setSetupName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupLoading, setSetupLoading] = useState(false);
  const [forgotStep, setForgotStep] = useState<'email' | 'verify' | 'reset'>('email');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotConfirmPass, setForgotConfirmPass] = useState('');
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [otpSentViaEmail, setOtpSentViaEmail] = useState(false);
  const [otpNeedsConfig, setOtpNeedsConfig] = useState(false);
  const [otpResendTimer, setOtpResendTimer] = useState(0);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);

  useEffect(() => {
    if (otpResendTimer <= 0) return;
    const id = setTimeout(() => setOtpResendTimer(prev => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(id);
  }, [otpResendTimer]);

  const openAccountSetup = () => {
    if (isOwnerConfigured) return;
    setAuthMode('setup');
    setSetupName('');
    setSetupEmail('');
    setSetupPassword('');
    setSetupConfirmPassword('');
    setSetupError(null);
    setLoginError(null);
  };

  const handleAccountSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOwnerConfigured) {
      setSetupError(isBn ? 'অ্যাকাউন্ট ইতিমধ্যে তৈরি করা হয়েছে।' : 'Account has already been set up.');
      return;
    }
    setSetupError(null);

    const name = setupName.trim();
    const em = setupEmail.trim().toLowerCase();
    const pw = setupPassword.trim();
    const cpw = setupConfirmPassword.trim();

    if (!name) {
      setSetupError(isBn ? 'অনুগ্রহ করে নাম লিখুন।' : 'Please enter your name.');
      return;
    }
    if (!em || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setSetupError(isBn ? 'সঠিক Gmail ঠিকানা দিন।' : 'Please enter a valid Gmail address.');
      return;
    }
    if (pw.length < 4) {
      setSetupError(isBn ? 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' : 'Password must be at least 4 characters.');
      return;
    }
    if (pw !== cpw) {
      setSetupError(isBn ? 'দুইটি পাসওয়ার্ড মিলছে না।' : 'Passwords do not match.');
      return;
    }
    if ((dbState.users || []).some(u => u.email.toLowerCase() === em)) {
      setSetupError(isBn ? 'এই জিমেইলটি ইতিমধ্যে ব্যবহার করা হয়েছে।' : 'This Gmail is already used.');
      return;
    }

    try {
      setSetupLoading(true);
      setDbState(prev => ({
        ...prev,
        adminPassword: pw,
        settings: {
          ...prev.settings,
          ownerName: name,
          ownerEmail: em,
          driveAccountEmail: em,
          adminPassword: pw,
        },
      }));

      const sessionUser = auth.currentUser || currentUser || (await ensureFirebaseSession());
      if (sessionUser) {
        await setDoc(
          doc(db, 'settings', 'config'),
          { ownerName: name, ownerEmail: em, driveAccountEmail: em, adminPassword: pw },
          { merge: true }
        );
      }

      setAppUser({
        email: em,
        name,
        role: 'Admin',
        permissions: defaultPermissions,
      });
      setAuthMode('login');
      setSetupName('');
      setSetupEmail('');
      setSetupPassword('');
      setSetupConfirmPassword('');
      showToast(isBn ? 'অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে!' : 'Account created successfully!');
    } catch (err: any) {
      setSetupError(err?.message || (isBn ? 'অ্যাকাউন্ট তৈরি ব্যর্থ হয়েছে।' : 'Failed to create account.'));
    } finally {
      setSetupLoading(false);
    }
  };

  const openForgotPassword = () => {
    setAuthMode('forgot');
    setForgotStep('email');
    setForgotEmail(loginEmail.trim());
    setForgotOtp('');
    setForgotNewPass('');
    setForgotConfirmPass('');
    setForgotError(null);
    setForgotSuccess(null);
    setOtpSentViaEmail(false);
    setOtpNeedsConfig(false);
    setVerifiedEmail(null);
  };

  const handleSendRecoveryOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    const em = forgotEmail.trim().toLowerCase();
    if (!em || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setForgotError(isBn ? 'সঠিক Gmail ঠিকানা দিন।' : 'Please enter a valid Gmail address.');
      return;
    }

    let isOwner = isOwnerEmail(em);
    let matchedUser = (dbState.users || []).find(u => u.email.toLowerCase() === em);

    if (!isOwner && !matchedUser) {
      const sessionUser = auth.currentUser || (await ensureFirebaseSession());
      if (sessionUser) {
        try {
          const [settingsSnap, usersSnap] = await Promise.all([
            getDoc(doc(db, 'settings', 'config')),
            getDocs(collection(db, 'users')),
          ]);
          const sData = settingsSnap.exists() ? (settingsSnap.data() as Settings) : undefined;
          const cloudUsers: UserAccount[] = [];
          usersSnap.forEach(d => cloudUsers.push(d.data() as UserAccount));
          const configuredOwner = (sData?.ownerEmail || '').trim().toLowerCase();
          isOwner = configuredOwner
            ? (configuredOwner === 'itawhid27apk@gmail.com' || configuredOwner === 'selcompany99@gmail.com'
                ? em === 'itawhid27apk@gmail.com' || em === 'selcompany99@gmail.com'
                : em === configuredOwner)
            : em === 'itawhid27apk@gmail.com' || em === 'selcompany99@gmail.com';
          matchedUser = cloudUsers.find(u => (u.email || '').trim().toLowerCase() === em);
          setDbState(prev => ({
            ...prev,
            settings: sData ? { ...prev.settings, ...sData } : prev.settings,
            adminPassword: sData?.adminPassword || prev.adminPassword,
            users: cloudUsers,
          }));
        } catch {}
      }
    }

    if (!isOwner && !matchedUser && (currentUser || (dbState.users || []).length > 0)) {
      setForgotError(isBn ? 'এই জিমেইল দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি।' : 'No account found with this Gmail address.');
      return;
    }

    try {
      setForgotLoading(true);
      const res = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: em }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.status === 404 || !contentType.includes('application/json')) {
        setOtpSentViaEmail(false);
        setOtpNeedsConfig(true);
        setForgotStep('verify');
        return;
      }

      const data = await res.json();
      if (res.ok && data.ok) {
        setOtpSentViaEmail(true);
        setOtpNeedsConfig(false);
        setForgotStep('verify');
        setOtpResendTimer(60);
        setForgotSuccess(
          isBn
            ? `${em} ঠিকানায় ৬ সংখ্যার OTP পাঠানো হয়েছে।`
            : `A 6-digit verification code has been sent to ${em}.`
        );
      } else if (data.mode === 'unconfigured') {
        setOtpSentViaEmail(false);
        setOtpNeedsConfig(true);
        setForgotStep('verify');
      } else {
        setForgotError(data.error || (isBn ? 'OTP পাঠানো যায়নি।' : 'Failed to send verification code.'));
      }
    } catch {
      setOtpSentViaEmail(false);
      setOtpNeedsConfig(true);
      setForgotStep('verify');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleVerifyRecoveryOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    const em = forgotEmail.trim().toLowerCase();
    const otp = forgotOtp.trim();
    if (!/^\d{6}$/.test(otp)) {
      setForgotError(isBn ? '৬ সংখ্যার সঠিক OTP দিন।' : 'Please enter the 6-digit verification code.');
      return;
    }

    try {
      setForgotLoading(true);
      const res = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: em, otp }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.verified) {
        setVerifiedEmail(em);
        setForgotStep('reset');
        setForgotError(null);
        setForgotSuccess(
          isBn
            ? 'OTP যাচাই সফল হয়েছে। এখন নতুন পাসওয়ার্ড সেট করুন।'
            : 'Verification successful! Set your new password below.'
        );
      } else {
        setForgotError(data.error || (isBn ? 'ভুল বা মেয়াদোত্তীর্ণ OTP কোড।' : 'Incorrect or expired verification code.'));
      }
    } catch {
      setForgotError(isBn ? 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।' : 'Failed to verify code with server.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleVerifyRecoveryWithGoogle = async () => {
    setForgotError(null);
    setForgotSuccess(null);
    const targetEm = forgotEmail.trim().toLowerCase();

    try {
      setForgotLoading(true);
      const res = await googleSignIn(targetEm);
      if (!res?.user) {
        setForgotError(isBn ? 'গুগল ভেরিফিকেশন সম্পন্ন হয়নি।' : 'Google verification did not complete.');
        return;
      }

      const verifiedList = res.verifiedEmails?.length
        ? res.verifiedEmails
        : res.user.email
          ? [res.user.email.trim().toLowerCase()]
          : [];
      const signedEm = (res.user.email || verifiedList[0] || '').trim().toLowerCase();

      const isTargetOwner = isOwnerEmail(targetEm);
      const isSignedOwner = isOwnerEmail(signedEm) || verifiedList.some(em => isOwnerEmail(em));

      if (isTargetOwner || isSignedOwner) {
        const ownerEmailToSet = targetEm || signedEm || effectiveOwnerEmail;
        setForgotEmail(ownerEmailToSet);
        setCurrentUser(res.user);
        setVerifiedEmail(ownerEmailToSet);
        setForgotStep('reset');
        setForgotSuccess(
          isBn
            ? 'Google অ্যাকাউন্ট যাচাই সফল হয়েছে! এখন নতুন পাসওয়ার্ড সেট করুন।'
            : 'Google account verified! Set your new password below.'
        );
        return;
      }

      if (verifiedList.includes(targetEm)) {
        let userExists = (dbState.users || []).some(u => u.email.toLowerCase() === targetEm);
        if (!userExists) {
          const snap = await getDocs(collection(db, 'users'));
          const fetchedUsers: UserAccount[] = [];
          snap.forEach(d => fetchedUsers.push(d.data() as UserAccount));
          if (fetchedUsers.length > 0) {
            setDbState(prev => ({ ...prev, users: fetchedUsers }));
          }
          userExists = fetchedUsers.some(u => u.email.toLowerCase() === targetEm);
        }
        if (!userExists) {
          setForgotError(isBn ? 'এই জিমেইল দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি।' : 'No account found with this Gmail address.');
          return;
        }

        setCurrentUser(res.user);
        setVerifiedEmail(targetEm);
        setForgotStep('reset');
        setForgotSuccess(
          isBn
            ? 'Google অ্যাকাউন্ট যাচাই হয়েছে। এখন নতুন পাসওয়ার্ড সেট করুন।'
            : 'Google account verified! Set your new password below.'
        );
        return;
      }

      let matchedUserEmail = verifiedList.find(em =>
        (dbState.users || []).some(u => u.email.toLowerCase() === em)
      );
      if (!matchedUserEmail) {
        try {
          const snap = await getDocs(collection(db, 'users'));
          const fetchedUsers: UserAccount[] = [];
          snap.forEach(d => fetchedUsers.push(d.data() as UserAccount));
          if (fetchedUsers.length > 0) {
            setDbState(prev => ({ ...prev, users: fetchedUsers }));
          }
          matchedUserEmail = verifiedList.find(em =>
            fetchedUsers.some(u => u.email.toLowerCase() === em)
          );
        } catch {}
      }

      if (matchedUserEmail) {
        setForgotEmail(matchedUserEmail);
        setCurrentUser(res.user);
        setVerifiedEmail(matchedUserEmail);
        setForgotStep('reset');
        setForgotSuccess(
          isBn
            ? `Google অ্যাকাউন্ট (${matchedUserEmail}) যাচাই সফল হয়েছে! নতুন পাসওয়ার্ড সেট করুন।`
            : `Google account (${matchedUserEmail}) verified! Set your new password below.`
        );
        return;
      }

      setForgotError(
        isBn
          ? `আপনার গুগল অ্যাকাউন্ট (${signedEm}) এই সফটওয়্যারে পাওয়া যায়নি।`
          : `Google account (${signedEm}) was not found in this application.`
      );
      return;
    } catch (err: any) {
      setForgotError(formatAuthError(err));
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);

    const em = (verifiedEmail || '').trim().toLowerCase();
    if (!em || em !== forgotEmail.trim().toLowerCase()) {
      setForgotError(isBn ? 'অনুগ্রহ করে প্রথমে জিমেইল যাচাই করুন।' : 'Please complete Gmail verification first.');
      return;
    }
    if (forgotNewPass.length < 4) {
      setForgotError(isBn ? 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' : 'Password must be at least 4 characters.');
      return;
    }
    if (forgotNewPass !== forgotConfirmPass) {
      setForgotError(isBn ? 'দুইটি পাসওয়ার্ড মিলছে না।' : 'Passwords do not match.');
      return;
    }

    try {
      setForgotLoading(true);
      const sessionUser = auth.currentUser || currentUser || (await ensureFirebaseSession());
      if (isOwnerEmail(em)) {
        setDbState(prev => ({
          ...prev,
          adminPassword: forgotNewPass,
          settings: { ...prev.settings, adminPassword: forgotNewPass },
        }));
        if (sessionUser) {
          await setDoc(doc(db, 'settings', 'config'), { adminPassword: forgotNewPass }, { merge: true });
        }
      } else {
        const targetUser = (dbState.users || []).find(u => u.email.toLowerCase() === em);
        if (!targetUser) {
          setForgotError(isBn ? 'ইউজার পাওয়া যায়নি।' : 'User account not found.');
          return;
        }
        setDbState(prev => ({
          ...prev,
          users: prev.users.map(u => (u.id === targetUser.id ? { ...u, password: forgotNewPass } : u)),
        }));
        if (sessionUser) {
          await setDoc(doc(db, 'users', targetUser.id), { password: forgotNewPass }, { merge: true });
        }
      }

      setAuthMode('login');
      setForgotStep('email');
      setLoginEmail(em);
      setLoginPassword('');
      setLoginError(null);
      setForgotNewPass('');
      setForgotConfirmPass('');
      setForgotOtp('');
      setVerifiedEmail(null);
      showToast(
        isBn
          ? 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! নতুন পাসওয়ার্ড দিয়ে লগইন করুন।'
          : 'Password recovered successfully! Sign in with your new password.'
      );
    } catch (err: any) {
      setForgotError(err?.message || (isBn ? 'পাসওয়ার্ড আপডেট ব্যর্থ হয়েছে।' : 'Failed to update password.'));
    } finally {
      setForgotLoading(false);
    }
  };

  const normalizePermissions = useCallback((perms?: Partial<UserPermissions> | null): UserPermissions => ({
    pages: {
      dashboard: perms?.pages?.dashboard ?? true,
      entry: perms?.pages?.entry ?? true,
      customers: perms?.pages?.customers ?? true,
      machines: perms?.pages?.machines ?? true,
      reports: perms?.pages?.reports ?? true,
      settings: perms?.pages?.settings ?? true,
    },
    actions: {
      add: perms?.actions?.add ?? true,
      edit: perms?.actions?.edit ?? true,
      delete: perms?.actions?.delete ?? true,
      pdf: perms?.actions?.pdf ?? true,
    },
  }), []);

  const liveLoggedUser = useMemo(() => {
    if (!appUser) return undefined;
    const em = appUser.email.trim().toLowerCase();
    return (dbState.users || []).find(u => u.email.trim().toLowerCase() === em);
  }, [appUser, dbState.users]);

  const currentUserPermissions = useMemo(() => {
    if (!appUser) {
      return {
        isOwnerOrAdmin: false,
        pages: defaultPermissions.pages,
        actions: defaultPermissions.actions,
        canAdd: false,
        canEdit: false,
        canDelete: false,
        canPdf: false,
      };
    }
    const effectiveRole = liveLoggedUser?.role || appUser.role;
    const isOwnerOrAdmin = isOwnerEmail(appUser.email) || effectiveRole === 'Admin';
    const normalized = normalizePermissions(liveLoggedUser?.permissions || appUser.permissions);
    if (isOwnerOrAdmin) {
      return {
        isOwnerOrAdmin: true,
        pages: defaultPermissions.pages,
        actions: defaultPermissions.actions,
        canAdd: true,
        canEdit: true,
        canDelete: true,
        canPdf: true,
      };
    }
    return {
      isOwnerOrAdmin: false,
      pages: normalized.pages,
      actions: normalized.actions,
      canAdd: normalized.actions.add,
      canEdit: normalized.actions.edit,
      canDelete: normalized.actions.delete,
      canPdf: normalized.actions.pdf,
    };
  }, [appUser, liveLoggedUser, isOwnerEmail, normalizePermissions]);

  const canAccessPage = useCallback((page: 'dashboard' | 'customers' | 'machines' | 'entry' | 'reports' | 'settings' | 'recycle') => {
    if (!appUser) return false;
    if (currentUserPermissions.isOwnerOrAdmin) return true;
    if (page === 'recycle') return currentUserPermissions.pages.settings;
    return currentUserPermissions.pages[page];
  }, [appUser, currentUserPermissions]);

  const hasAnyPageAccess = useMemo(() => {
    if (!appUser) return false;
    if (currentUserPermissions.isOwnerOrAdmin) return true;
    return Object.values(currentUserPermissions.pages).some(Boolean);
  }, [appUser, currentUserPermissions]);

  useEffect(() => {
    if (!appUser || !liveLoggedUser) return;
    const nextPerms = normalizePermissions(liveLoggedUser.permissions);
    const sameRole = appUser.role === liveLoggedUser.role;
    const sameName = appUser.name === liveLoggedUser.name;
    const samePerms = JSON.stringify(appUser.permissions) === JSON.stringify(nextPerms);
    if (!sameRole || !sameName || !samePerms) {
      setAppUser(prev =>
        prev
          ? {
              ...prev,
              name: liveLoggedUser.name,
              role: liveLoggedUser.role,
              permissions: nextPerms,
            }
          : prev
      );
    }
  }, [appUser, liveLoggedUser, normalizePermissions]);

  useEffect(() => {
    if (!appUser) return;
    if (!canAccessPage(activePage)) {
      const order: ('dashboard' | 'entry' | 'customers' | 'machines' | 'reports' | 'settings')[] = [
        'dashboard',
        'entry',
        'customers',
        'machines',
        'reports',
        'settings',
      ];
      const fallback = order.find(p => currentUserPermissions.pages[p]);
      if (fallback && fallback !== activePage) {
        setActivePage(fallback);
      }
    }
  }, [appUser, activePage, canAccessPage, currentUserPermissions.pages]);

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
        setCloudSettingsChecked(true);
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
          if (Array.isArray(dbState.users)) {
            dbState.users.forEach(u => batch.set(doc(db, 'users', u.id), u));
          }
          batch.set(doc(db, 'settings', 'config'), {
            ...dbState.settings,
            adminPassword: dbState.adminPassword || '1234',
          });
          await batch.commit();
        } else {
          const settingsSnap = await getDoc(doc(db, 'settings', 'config'));
          if (
            !settingsSnap.exists() &&
            (dbState.settings?.ownerEmail || (dbState.adminPassword && dbState.adminPassword !== '1234'))
          ) {
            await setDoc(doc(db, 'settings', 'config'), {
              ...dbState.settings,
              adminPassword: dbState.settings?.adminPassword || dbState.adminPassword || '1234',
            }, { merge: true });
          }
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

    // Listen to users
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      const items: UserAccount[] = [];
      snap.forEach(d => items.push(d.data() as UserAccount));
      setDbState(prev => ({ ...prev, users: items }));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'users'));

    // Listen to settings
    const unsubSettings = onSnapshot(doc(db, 'settings', 'config'), (snap) => {
      setCloudSettingsChecked(true);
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
    }, (err) => {
      setCloudSettingsChecked(true);
      handleFirestoreError(err, OperationType.GET, 'settings/config');
    });

    return () => {
      unsubCust();
      unsubMach();
      unsubEntries();
      unsubTrash();
      unsubUsers();
      unsubSettings();
    };
  }, [currentUser]);

  // Track latest cloud data modification timestamp (so Owner's connected Drive can catch up on Staff edits)
  const markCloudDataChanged = useCallback(() => {
    const nowIso = new Date().toISOString();
    setDbState(prev => ({
      ...prev,
      settings: { ...prev.settings, lastDataChangedAt: nowIso },
    }));
    if (auth.currentUser || currentUser) {
      setDoc(doc(db, 'settings', 'config'), { lastDataChangedAt: nowIso }, { merge: true }).catch(() => {});
    }
  }, [currentUser]);

  const lastAutoBackedSignatureRef = useRef<string>('');

  // Automatic Google Drive backup trigger (debounced on data changes & catches up on Staff edits)
  useEffect(() => {
    if (!isGoogleConnected || !dbState.settings?.autoBackupDrive) return;

    const dataSignature = `${dbState.customers.length}|${dbState.machines.length}|${dbState.entries.length}|${dbState.customers.map(c => c.updatedAt || c.id).join(',')}|${dbState.machines.map(m => m.updatedAt || m.id).join(',')}|${dbState.entries.map(e => e.created || e.id).join(',')}`;
    const hasPendingStaffChanges = Boolean(
      dbState.settings?.lastDataChangedAt &&
      (!dbState.settings?.lastDriveBackupIso || dbState.settings.lastDataChangedAt > dbState.settings.lastDriveBackupIso)
    );

    if (dataSignature === lastAutoBackedSignatureRef.current && !hasPendingStaffChanges) {
      return;
    }

    if (autoBackupTimerRef.current) {
      clearTimeout(autoBackupTimerRef.current);
    }

    const delayMs = hasPendingStaffChanges ? 4000 : 30000;

    autoBackupTimerRef.current = setTimeout(async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        const res = await uploadBackupToDrive(dbState, token);
        const timeStr = new Date().toLocaleTimeString();
        const isoNow = new Date().toISOString();
        const connectedEm = (currentUser?.email || dbState.settings?.driveAccountEmail || effectiveOwnerEmail).trim().toLowerCase();
        lastAutoBackedSignatureRef.current = dataSignature;

        setDbState(prev => ({
          ...prev,
          settings: {
            ...prev.settings,
            driveAccountEmail: connectedEm,
            lastDriveBackupTime: timeStr,
            lastDriveBackupFile: res.name,
            lastDriveBackupIso: isoNow,
          },
        }));

        if (auth.currentUser || currentUser) {
          await setDoc(doc(db, 'settings', 'config'), {
            driveAccountEmail: connectedEm,
            lastDriveBackupTime: timeStr,
            lastDriveBackupFile: res.name,
            lastDriveBackupIso: isoNow,
          }, { merge: true });
        }
      } catch (e: any) {
        if (String(e?.message || '').includes('401')) {
          setCachedAccessToken(null);
        }
        console.warn('Auto backup to Drive skipped:', e);
      }
    }, delayMs);

    return () => {
      if (autoBackupTimerRef.current) {
        clearTimeout(autoBackupTimerRef.current);
      }
    };
  }, [
    dbState.customers,
    dbState.machines,
    dbState.entries,
    dbState.settings?.lastDataChangedAt,
    dbState.settings?.lastDriveBackupIso,
    dbState.settings?.autoBackupDrive,
    isGoogleConnected,
    currentUser,
    effectiveOwnerEmail,
  ]);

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
  const handleGoogleSignIn = async (quiet = false): Promise<{ user: User; accessToken: string } | null> => {
    if (!currentUserPermissions.isOwnerOrAdmin) return null;
    try {
      setAuthError(null);
      if (!quiet) showToast('Signing in with Google...');
      const hint = dbState.settings?.driveAccountEmail || dbState.settings?.ownerEmail || undefined;
      const res = await googleSignIn(hint);
      if (res?.user) {
        const connectedEmail = (res.user.email || res.verifiedEmails?.[0] || effectiveOwnerEmail).trim().toLowerCase();
        setCurrentUser(res.user);
        setAuthError(null);
        setDbState(prev => ({
          ...prev,
          settings: {
            ...prev.settings,
            driveAccountEmail: connectedEmail,
          },
        }));
        await setDoc(doc(db, 'settings', 'config'), { driveAccountEmail: connectedEmail }, { merge: true });
        if (!quiet) showToast(`Google Drive connected (${connectedEmail})!`);
        return { user: res.user, accessToken: res.accessToken };
      }
      return null;
    } catch (e: any) {
      console.error('Google sign-in error:', e);
      const msg = formatAuthError(e);
      setAuthError(msg);
      showToast(msg, 7000);
      return null;
    }
  };

  // Google Sign Out
  const handleGoogleSignOut = async () => {
    if (!currentUserPermissions.isOwnerOrAdmin) return;
    await logout();
    const anonUser = await ensureFirebaseSession();
    setCurrentUser(anonUser);
    setIsLiveSync(Boolean(anonUser));
    showToast(
      anonUser
        ? 'Disconnected Google Drive session on this browser. Live cloud sync remains active.'
        : 'Signed out. Local storage mode active.'
    );
  };

  // Manual Backup to Google Drive
  const handleManualDriveBackup = async () => {
    try {
      setIsBackingUpDrive(true);
      let token = await getAccessToken();
      if (!token) {
        const signInRes = await handleGoogleSignIn(true);
        token = signInRes?.accessToken || (await getAccessToken());
        if (!token) {
          showToast('Please complete Google sign-in to upload backup.');
          return;
        }
      }

      let res: { id: string; name: string };
      try {
        res = await uploadBackupToDrive(dbState, token);
      } catch (uploadErr: any) {
        if (String(uploadErr?.message || '').includes('401')) {
          setCachedAccessToken(null);
          const reAuth = await handleGoogleSignIn(true);
          if (!reAuth?.accessToken) throw uploadErr;
          res = await uploadBackupToDrive(dbState, reAuth.accessToken);
        } else {
          throw uploadErr;
        }
      }

      const timeStr = new Date().toLocaleTimeString();
      const isoNow = new Date().toISOString();
      const connectedEm = (auth.currentUser?.email || dbState.settings?.driveAccountEmail || effectiveOwnerEmail).trim().toLowerCase();

      setDbState(prev => ({
        ...prev,
        settings: {
          ...prev.settings,
          driveAccountEmail: connectedEm,
          lastDriveBackupTime: timeStr,
          lastDriveBackupFile: res.name,
          lastDriveBackupIso: isoNow,
        },
      }));
      if (auth.currentUser || currentUser) {
        await setDoc(doc(db, 'settings', 'config'), {
          driveAccountEmail: connectedEm,
          lastDriveBackupTime: timeStr,
          lastDriveBackupFile: res.name,
          lastDriveBackupIso: isoNow,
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
      let token = await getAccessToken();
      if (!token) {
        const signInRes = await handleGoogleSignIn(true);
        token = signInRes?.accessToken || (await getAccessToken());
        if (!token) {
          showToast('Please complete Google sign-in to load backups.');
          return;
        }
      }
      showToast('Fetching backups from Google Drive...');
      let list: DriveBackupFile[];
      try {
        list = await listDriveBackups(token);
      } catch (listErr: any) {
        if (String(listErr?.message || '').includes('401')) {
          setCachedAccessToken(null);
          const reAuth = await handleGoogleSignIn(true);
          if (!reAuth?.accessToken) throw listErr;
          list = await listDriveBackups(reAuth.accessToken);
        } else {
          throw listErr;
        }
      }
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
    if (!currentUserPermissions.isOwnerOrAdmin && !(currentUserPermissions.canAdd && currentUserPermissions.canEdit)) {
      showToast('You do not have permission for this action');
      e.target.value = '';
      return;
    }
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

  // User Management Actions
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserPermissions.isOwnerOrAdmin) {
      showToast('You do not have permission for this action');
      return;
    }
    const id = userEditId || uid();
    const newUser: UserAccount = {
      id,
      name: uName.trim(),
      email: uEmail.trim(),
      password: uPassword.trim(),
      role: uRole,
      permissions: uRole === 'Admin' ? defaultPermissions : normalizePermissions(uPermissions),
      createdAt: new Date().toISOString(),
    };

    setDbState(prev => {
      const exists = prev.users.some(u => u.id === id);
      return {
        ...prev,
        users: exists
          ? prev.users.map(u => (u.id === id ? newUser : u))
          : [...prev.users, newUser],
      };
    });

    if (currentUser) {
      try {
        await setDoc(doc(db, 'users', id), newUser);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${id}`);
      }
    }

    setIsUserModalOpen(false);
    setUserEditId(null);
    setUName('');
    setUEmail('');
    setUPassword('');
    setURole('Staff');
    setUPermissions(defaultPermissions);
    showToast('User saved successfully');
  };

  const handleEditUser = (id: string) => {
    if (!currentUserPermissions.isOwnerOrAdmin) {
      showToast('You do not have permission for this action');
      return;
    }
    requestAdmin('Enter the admin password to edit this user.', () => {
      const u = dbState.users.find(x => x.id === id);
      if (!u) return;
      setUserEditId(u.id);
      setUName(u.name);
      setUEmail(u.email);
      setUPassword(u.password || '');
      setURole(u.role);
      setUPermissions(normalizePermissions(u.permissions));
      setIsUserModalOpen(true);
    });
  };

  const handleDeleteUser = (id: string) => {
    if (!currentUserPermissions.isOwnerOrAdmin) {
      showToast('You do not have permission for this action');
      return;
    }
    requestAdmin('Enter the admin password to delete this user.', async () => {
      setDbState(prev => ({
        ...prev,
        users: prev.users.filter(u => u.id !== id),
      }));

      if (currentUser) {
        try {
          await deleteDoc(doc(db, 'users', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${id}`);
        }
      }
      showToast('User deleted');
    });
  };

  // Customer Actions
  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (customerEditId ? !currentUserPermissions.canEdit : !currentUserPermissions.canAdd) {
      showToast('You do not have permission for this action');
      return;
    }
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
        markCloudDataChanged();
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
    if (!currentUserPermissions.canEdit) {
      showToast('You do not have permission for this action');
      return;
    }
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
    if (!currentUserPermissions.canDelete) {
      showToast('You do not have permission for this action');
      return;
    }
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
          markCloudDataChanged();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `customers/${id}`);
        }
      }
    });
  };

  // Machine Actions
  const handleSaveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (machineEditId ? !currentUserPermissions.canEdit : !currentUserPermissions.canAdd) {
      showToast('You do not have permission for this action');
      return;
    }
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
        markCloudDataChanged();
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
    if (!currentUserPermissions.canEdit) {
      showToast('You do not have permission for this action');
      return;
    }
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
    if (!currentUserPermissions.canDelete) {
      showToast('You do not have permission for this action');
      return;
    }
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
          markCloudDataChanged();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `machines/${id}`);
        }
      }
    });
  };

  // Renewal Entry Actions
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (entryEditId ? !currentUserPermissions.canEdit : !currentUserPermissions.canAdd) {
      showToast('You do not have permission for this action');
      return;
    }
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
        markCloudDataChanged();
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
    if (!currentUserPermissions.canEdit) {
      showToast('You do not have permission for this action');
      return;
    }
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
    if (!currentUserPermissions.canDelete) {
      showToast('You do not have permission for this action');
      return;
    }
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
          markCloudDataChanged();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `entries/${id}`);
        }
      }
    });
  };

  // Trash & Recycle Bin Actions
  const handleRestoreTrash = async (id: string) => {
    if (!currentUserPermissions.canAdd && !currentUserPermissions.canEdit) {
      showToast('You do not have permission for this action');
      return;
    }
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
        markCloudDataChanged();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `trash/${id}`);
      }
    }
    showToast('Restore');
  };

  const handlePermanentDelete = (id: string) => {
    if (!currentUserPermissions.canDelete) {
      showToast('You do not have permission for this action');
      return;
    }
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

    setDbState(prev => ({
      ...prev,
      adminPassword: newAdminPass,
      settings: { ...prev.settings, adminPassword: newAdminPass },
    }));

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
    if (!currentUserPermissions.canPdf) {
      showToast('You do not have permission for this action');
      return;
    }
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

  if (!appUser) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', sans-serif",
        padding: '20px'
      }}>
        {toastMessage && (
          <div className="toast no-print" role="status">
            {toastMessage}
          </div>
        )}
        <div style={{
          width: '100%',
          maxWidth: '420px',
          background: '#ffffff',
          borderRadius: '20px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 10px 10px -5px rgba(0, 0, 0, 0.2)',
          padding: '32px',
          boxSizing: 'border-box',
          position: 'relative'
        }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
            <button
              type="button"
              onClick={() => handleLanguageChange(isBn ? 'en' : 'bn')}
              style={{
                background: '#f1f5f9',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '4px 10px',
                fontSize: '12px',
                fontWeight: 700,
                color: '#334155',
                cursor: 'pointer'
              }}
            >
              {isBn ? 'EN' : 'বাংলা'}
            </button>
          </div>

          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              background: '#0f172a',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '22px',
              fontWeight: 800,
              marginBottom: '12px',
              boxShadow: '0 10px 15px -3px rgba(15, 23, 42, 0.3)'
            }}>
              EM
            </div>
            <h1 style={{ fontSize: '24px', fontWeight: 800, color: '#0f172a', margin: 0 }}>Embroidery Machine</h1>
          </div>

          {authMode === 'login' ? (
            <>
              {loginError && (
                <div style={{
                  marginBottom: '18px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b42318',
                  fontSize: '13.5px',
                  fontWeight: 500,
                  textAlign: 'center'
                }}>
                  {loginError}
                </div>
              )}

              <form onSubmit={handleAppLogin}>
                <div style={{ marginBottom: '16px' }}>
                  <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    {isBn ? 'Gmail ঠিকানা' : 'Gmail Address'}
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14.5px',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    {isBn ? 'পাসওয়ার্ড' : 'Password'}
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14.5px',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '20px' }}>
                  <button
                    type="button"
                    onClick={openForgotPassword}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#2563eb',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    {isBn ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot Password?'}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loginLoading}
                  style={{
                    width: '100%',
                    padding: '13px',
                    borderRadius: '10px',
                    background: '#0f172a',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '15px',
                    fontWeight: 700,
                    cursor: loginLoading ? 'not-allowed' : 'pointer',
                    opacity: loginLoading ? 0.75 : 1,
                    boxShadow: '0 4px 6px -1px rgba(15, 23, 42, 0.2)'
                  }}
                >
                  {loginLoading
                    ? (isBn ? 'সাইন ইন হচ্ছে...' : 'Signing in...')
                    : (isBn ? 'সাইন ইন' : 'Sign In')}
                </button>
              </form>

              {!isOwnerConfigured && cloudSettingsChecked && (
                <div style={{ marginTop: '16px', textAlign: 'center' }}>
                  <button
                    type="button"
                    onClick={openAccountSetup}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#2563eb',
                      fontSize: '13.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    {isBn ? 'অ্যাকাউন্ট তৈরি করুন' : 'Create Account'}
                  </button>
                </div>
              )}
            </>
          ) : authMode === 'setup' ? (
            <div>
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0f172a', margin: '0 0 14px 0', textAlign: 'center' }}>
                {isBn ? 'অ্যাকাউন্ট তৈরি করুন' : 'Create Account'}
              </h2>

              {setupError && (
                <div style={{
                  marginBottom: '14px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b42318',
                  fontSize: '13px',
                  fontWeight: 500,
                  textAlign: 'center'
                }}>
                  {setupError}
                </div>
              )}

              <form onSubmit={handleAccountSetupSubmit}>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    {isBn ? 'নাম' : 'Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={setupName}
                    onChange={(e) => setSetupName(e.target.value)}
                    placeholder={isBn ? 'আপনার নাম লিখুন' : 'Your full name'}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14.5px',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    {isBn ? 'Gmail ঠিকানা' : 'Gmail Address'}
                  </label>
                  <input
                    type="email"
                    required
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14.5px',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    {isBn ? 'পাসওয়ার্ড' : 'Password'}
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    required
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="••••••••"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14.5px',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '18px' }}>
                  <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    {isBn ? 'পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm Password'}
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    required
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14.5px',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={setupLoading}
                  style={{
                    width: '100%',
                    padding: '13px',
                    borderRadius: '10px',
                    background: '#0f172a',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '14.5px',
                    fontWeight: 700,
                    cursor: setupLoading ? 'not-allowed' : 'pointer',
                    opacity: setupLoading ? 0.7 : 1
                  }}
                >
                  {setupLoading
                    ? (isBn ? 'তৈরি হচ্ছে...' : 'Creating...')
                    : (isBn ? 'অ্যাকাউন্ট তৈরি করুন' : 'Create Account')}
                </button>
              </form>

              <div style={{ textAlign: 'center', marginTop: '16px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setSetupError(null);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  ← {isBn ? 'লগইনে ফিরে যান' : 'Back to Sign In'}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0f172a', margin: '0 0 14px 0', textAlign: 'center' }}>
                {forgotStep === 'reset'
                  ? (isBn ? 'নতুন পাসওয়ার্ড সেট করুন' : 'Set New Password')
                  : (isBn ? 'পাসওয়ার্ড পুনরুদ্ধার' : 'Password Recovery')}
              </h2>

              {forgotError && (
                <div style={{
                  marginBottom: '14px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b42318',
                  fontSize: '13px',
                  fontWeight: 500,
                  textAlign: 'center'
                }}>
                  {forgotError}
                </div>
              )}

              {forgotSuccess && (
                <div style={{
                  marginBottom: '14px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  color: '#065f46',
                  fontSize: '13px',
                  fontWeight: 500,
                  textAlign: 'center'
                }}>
                  {forgotSuccess}
                </div>
              )}

              {forgotStep === 'email' && (
                <form onSubmit={handleSendRecoveryOtp}>
                  <div style={{ marginBottom: '18px' }}>
                    <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                      {isBn ? 'আপনার Gmail ঠিকানা' : 'Your Gmail Address'}
                    </label>
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="name@gmail.com"
                      style={{
                        width: '100%',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        border: '1px solid #cbd5e1',
                        fontSize: '14.5px',
                        outline: 'none',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={forgotLoading}
                    style={{
                      width: '100%',
                      padding: '13px',
                      borderRadius: '10px',
                      background: '#0f172a',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: '14.5px',
                      fontWeight: 700,
                      cursor: forgotLoading ? 'not-allowed' : 'pointer',
                      opacity: forgotLoading ? 0.7 : 1
                    }}
                  >
                    {forgotLoading
                      ? (isBn ? 'পাঠানো হচ্ছে...' : 'Sending...')
                      : (isBn ? 'OTP কোড পাঠান' : 'Send Verification Code')}
                  </button>
                </form>
              )}

              {forgotStep === 'verify' && (
                <div>
                  {otpSentViaEmail ? (
                    <form onSubmit={handleVerifyRecoveryOtp}>
                      <div style={{ marginBottom: '14px' }}>
                        <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                          {isBn ? '৬ সংখ্যার OTP কোড' : '6-Digit Verification Code'}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]{6}"
                          maxLength={6}
                          required
                          value={forgotOtp}
                          onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          style={{
                            width: '100%',
                            padding: '12px 14px',
                            borderRadius: '10px',
                            border: '1px solid #cbd5e1',
                            fontSize: '20px',
                            fontWeight: 800,
                            letterSpacing: '6px',
                            textAlign: 'center',
                            outline: 'none',
                            boxSizing: 'border-box'
                          }}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={forgotLoading}
                        style={{
                          width: '100%',
                          padding: '13px',
                          borderRadius: '10px',
                          background: '#0f172a',
                          color: '#ffffff',
                          border: 'none',
                          fontSize: '14.5px',
                          fontWeight: 700,
                          cursor: forgotLoading ? 'not-allowed' : 'pointer',
                          marginBottom: '12px'
                        }}
                      >
                        {forgotLoading
                          ? (isBn ? 'যাচাই হচ্ছে...' : 'Verifying...')
                          : (isBn ? 'OTP যাচাই করুন' : 'Verify Code')}
                      </button>

                      <div style={{ textAlign: 'center', marginBottom: '14px' }}>
                        <button
                          type="button"
                          disabled={otpResendTimer > 0 || forgotLoading}
                          onClick={() => handleSendRecoveryOtp()}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: otpResendTimer > 0 ? '#94a3b8' : '#2563eb',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: otpResendTimer > 0 ? 'default' : 'pointer'
                          }}
                        >
                          {otpResendTimer > 0
                            ? (isBn ? `আবার পাঠান (${otpResendTimer}s)` : `Resend Code (${otpResendTimer}s)`)
                            : (isBn ? 'আবার OTP পাঠান' : 'Resend Code')}
                        </button>
                      </div>
                    </form>
                  ) : null}

                  <button
                    type="button"
                    disabled={forgotLoading}
                    onClick={handleVerifyRecoveryWithGoogle}
                    className="gsi-material-button"
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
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
                      <span className="gsi-material-button-contents">
                        {isBn ? 'Google দিয়ে Gmail যাচাই করুন' : 'Verify Gmail with Google'}
                      </span>
                    </div>
                  </button>
                </div>
              )}

              {forgotStep === 'reset' && (
                <form onSubmit={handleResetPasswordSubmit}>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                      {isBn ? 'নতুন পাসওয়ার্ড' : 'New Password'}
                    </label>
                    <input
                      type="password"
                      minLength={4}
                      required
                      value={forgotNewPass}
                      onChange={(e) => setForgotNewPass(e.target.value)}
                      placeholder="••••••••"
                      style={{
                        width: '100%',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        border: '1px solid #cbd5e1',
                        fontSize: '14.5px',
                        outline: 'none',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>

                  <div style={{ marginBottom: '18px' }}>
                    <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                      {isBn ? 'পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm New Password'}
                    </label>
                    <input
                      type="password"
                      minLength={4}
                      required
                      value={forgotConfirmPass}
                      onChange={(e) => setForgotConfirmPass(e.target.value)}
                      placeholder="••••••••"
                      style={{
                        width: '100%',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        border: '1px solid #cbd5e1',
                        fontSize: '14.5px',
                        outline: 'none',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={forgotLoading}
                    style={{
                      width: '100%',
                      padding: '13px',
                      borderRadius: '10px',
                      background: '#0f172a',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: '14.5px',
                      fontWeight: 700,
                      cursor: forgotLoading ? 'not-allowed' : 'pointer'
                    }}
                  >
                    {forgotLoading
                      ? (isBn ? 'সেভ হচ্ছে...' : 'Saving...')
                      : (isBn ? 'নতুন পাসওয়ার্ড সেভ করুন' : 'Save New Password')}
                  </button>
                </form>
              )}

              <div style={{ textAlign: 'center', marginTop: '16px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setForgotError(null);
                    setForgotSuccess(null);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  ← {isBn ? 'লগইনে ফিরে যান' : 'Back to Sign In'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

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
          <div className="logoMark">EM</div>
          <div>
            <b>Embroidery Machine</b>
            <small id="brandSub">{dbState.settings?.name || t('Renewal manager')}</small>
          </div>
        </div>
        <nav className="nav">
          {canAccessPage('dashboard') && (
            <button
              className={activePage === 'dashboard' ? 'active' : ''}
              onClick={() => { setActivePage('dashboard'); window.scrollTo(0, 0); }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z"/></svg>
              <span className="navtxt">{t('Dashboard')}</span>
            </button>
          )}
          {canAccessPage('entry') && (
            <button
              className={activePage === 'entry' ? 'active' : ''}
              onClick={() => { setActivePage('entry'); window.scrollTo(0, 0); }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
              <span className="navtxt">{t('Entry')}</span>
            </button>
          )}
          {canAccessPage('customers') && (
            <button
              className={activePage === 'customers' ? 'active' : ''}
              onClick={() => { setActivePage('customers'); window.scrollTo(0, 0); }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/></svg>
              <span className="navtxt">{t('Customers')}</span>
            </button>
          )}
          {canAccessPage('machines') && (
            <button
              className={activePage === 'machines' ? 'active' : ''}
              onClick={() => { setActivePage('machines'); window.scrollTo(0, 0); }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h4M7 14h10"/></svg>
              <span className="navtxt">{t('Machines')}</span>
            </button>
          )}
          {canAccessPage('reports') && (
            <button
              className={activePage === 'reports' ? 'active' : ''}
              onClick={() => { setActivePage('reports'); window.scrollTo(0, 0); }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
              <span className="navtxt">{t('PDF & Reports')}</span>
            </button>
          )}
          {canAccessPage('settings') && (
            <button
              className={activePage === 'settings' ? 'active' : ''}
              onClick={() => { setActivePage('settings'); window.scrollTo(0, 0); }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>
              <span className="navtxt">{t('Settings')}</span>
            </button>
          )}
        </nav>

        {/* Sidebar User & Sync Status */}
        <div className="sidebar-footer">
          <div style={{ color: '#aab4c3', fontSize: '12px' }}>
            <div className="sidebar-logout-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span className="sidebar-user-name" style={{ fontWeight: 800, color: '#ffffff' }}>{appUser?.name}</span>
              <button
                type="button"
                className="sidebar-logout-btn"
                onClick={handleAppLogout}
                style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '10.5px', fontWeight: 700, padding: 0 }}
              >
                Logout
              </button>
            </div>
            <div className="sidebar-user-meta">
              <div style={{ color: '#94a3b8', fontSize: '11px', marginBottom: '4px' }}>
                Role: <span style={{ color: '#38bdf8', fontWeight: 600 }}>{appUser?.role}</span>
              </div>
              {currentUser ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#10b981', fontWeight: 700, fontSize: '11px' }}>
                  <span className="sync-dot" />
                  <span>{t('Cloud Synced (Live)')}</span>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#f59e0b', fontWeight: 700, fontSize: '11px' }}>
                  <span className="sync-dot offline" />
                  <span>Local Storage</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main>
        <div className="mobile-logout-bar no-print">
          <button
            type="button"
            className="mobile-logout-btn"
            onClick={handleAppLogout}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Logout</span>
          </button>
        </div>

        {!hasAnyPageAccess && (
          <div className="panel" style={{ textAlign: 'center', padding: '40px 24px' }}>
            <h2>{t('No page access assigned')}</h2>
          </div>
        )}

        {/* 1. DASHBOARD PAGE */}
        {canAccessPage('dashboard') && (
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
                        {currentUserPermissions.canAdd && (
                          <button
                            type="button"
                            className="arenew"
                            onClick={() => {
                              setEntryEditId(null);
                              setECustomerId(x.c.id);
                              setEMachineId(x.m.id);
                              setEPassword('');
                              setEDays(30);
                              setEDate(isoToday());
                              setEExpiry(addDays(isoToday(), 30));
                              setENote('');
                              setIsEntryModalOpen(true);
                              if (canAccessPage('entry')) setActivePage('entry');
                            }}
                          >
                            <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12A9 9 0 0 1 18.5 5.8L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/></svg>
                            <span>{t('Renew')}</span>
                          </button>
                        )}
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
              {currentUserPermissions.canAdd && (
                <button
                  className="btn sm"
                  onClick={() => {
                    setEntryEditId(null);
                    setIsEntryModalOpen(true);
                  }}
                >
                  {t('New entry')}
                </button>
              )}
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
                    {currentUserPermissions.canPdf && <th>PDF</th>}
                  </tr>
                </thead>
                <tbody>
                  {recentRenewals.length === 0 ? (
                    <tr><td colSpan={currentUserPermissions.canPdf ? 7 : 6} className="empty">{t('No renewals recorded yet.')}</td></tr>
                  ) : (
                    recentRenewals.map(en => {
                      const c = getCustomer(en.customerId);
                      const m = getMachine(en.machineId);
                      const n = remaining(en.expiry);
                      const statusTag = n < 0 ? (
                        <span className="tag bad">{t('Expired')}</span>
                      ) : n <= 7 ? (
                        currentUserPermissions.canAdd ? (
                          <button
                            type="button"
                            className="renew-tag green-renew-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEntryEditId(null);
                              setECustomerId(en.customerId);
                              setEMachineId(en.machineId);
                              setEPassword('');
                              setEDays(30);
                              setEDate(isoToday());
                              setEExpiry(addDays(isoToday(), 30));
                              setENote('');
                              setIsEntryModalOpen(true);
                              if (canAccessPage('entry')) setActivePage('entry');
                            }}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12A9 9 0 0 1 18.5 5.8L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/></svg>
                            <span>{t('Renew')}</span>
                          </button>
                        ) : (
                          <span className="renew-tag">{t('Due soon')}</span>
                        )
                      ) : (
                        <span className="tag ok">{t('Active')}</span>
                      );

                      return (
                        <tr
                          key={en.id}
                          style={{ cursor: currentUserPermissions.canAdd ? 'pointer' : 'default' }}
                          onClick={() => {
                            if (!currentUserPermissions.canAdd) return;
                            setEntryEditId(null);
                            setECustomerId(en.customerId);
                            setEMachineId(en.machineId);
                            setEPassword('');
                            setEDays(30);
                            setEDate(isoToday());
                            setEExpiry(addDays(isoToday(), 30));
                            setENote('');
                            setIsEntryModalOpen(true);
                            if (canAccessPage('entry')) setActivePage('entry');
                          }}
                        >
                          <td>{c?.name || '—'}</td>
                          <td>{m?.machineNo || '—'}</td>
                          <td>{en.date}</td>
                          <td>{isBn ? bnd(en.days) : en.days} {t('Days')}</td>
                          <td>{en.expiry}</td>
                          <td>{statusTag}</td>
                          {currentUserPermissions.canPdf && (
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
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        )}

        {/* 2. CUSTOMERS PAGE */}
        {canAccessPage('customers') && (
        <section className={`page ${activePage === 'customers' ? 'active' : ''}`} id="customers">
          {currentUserPermissions.canAdd && (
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
                    {(currentUserPermissions.canEdit || currentUserPermissions.canDelete) && <th>{t('Action')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {dbState.customers.filter(c =>
                    `${c.name} ${c.company || ''} ${c.phone} ${c.address || ''}`.toLowerCase().includes(customerSearch.toLowerCase())
                  ).length === 0 ? (
                    <tr><td colSpan={(currentUserPermissions.canEdit || currentUserPermissions.canDelete) ? 4 : 3} className="empty">{t('No customers found')}</td></tr>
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
                            {(currentUserPermissions.canEdit || currentUserPermissions.canDelete) && (
                              <td>
                                {currentUserPermissions.canEdit && (
                                  <>
                                    <button
                                      className="btn ghost sm"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleEditCustomer(c.id);
                                      }}
                                    >
                                      {t('Edit')}
                                    </button>{' '}
                                  </>
                                )}
                                {currentUserPermissions.canDelete && (
                                  <button
                                    className="btn red sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteCustomer(c.id);
                                    }}
                                  >
                                    {t('Delete')}
                                  </button>
                                )}
                              </td>
                            )}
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
                  {currentUserPermissions.canPdf && (
                    <>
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
                    </>
                  )}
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
                          {currentUserPermissions.canPdf && (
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
                          )}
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
                          {currentUserPermissions.canAdd && (
                            <button
                              className="btn sm"
                              onClick={() => {
                                setEntryEditId(null);
                                setECustomerId(detailCustomerId);
                                setEMachineId(m.id);
                                setEPassword('');
                                setEDays(30);
                                setEDate(isoToday());
                                setEExpiry(addDays(isoToday(), 30));
                                setENote('');
                                setIsEntryModalOpen(true);
                                if (canAccessPage('entry')) setActivePage('entry');
                              }}
                            >
                              {t('Renew / Entry')}
                            </button>
                          )}
                          {en && currentUserPermissions.canEdit && (
                            <button
                              className="btn ghost sm"
                              onClick={() => handleEditEntry(en.id)}
                            >
                              {t('Edit')}
                            </button>
                          )}
                          {currentUserPermissions.canEdit && (
                            <button
                              className="btn ghost sm"
                              onClick={() => handleEditMachine(m.id)}
                            >
                              {t('Edit Machine')}
                            </button>
                          )}
                          {currentUserPermissions.canDelete && (
                            <button
                              className="btn red sm"
                              onClick={() => handleDeleteMachine(m.id)}
                            >
                              {t('Delete')}
                            </button>
                          )}
                          {currentUserPermissions.canPdf && (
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
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </section>
        )}

        {/* 3. MACHINES PAGE */}
        {canAccessPage('machines') && (
        <section className={`page ${activePage === 'machines' ? 'active' : ''}`} id="machines">
          {currentUserPermissions.canAdd && (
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
                    {(currentUserPermissions.canEdit || currentUserPermissions.canDelete || currentUserPermissions.canPdf) && <th>{t('Action')}</th>}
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
                    <tr><td colSpan={(currentUserPermissions.canEdit || currentUserPermissions.canDelete || currentUserPermissions.canPdf) ? 6 : 5} className="empty">{t('No machines found')}</td></tr>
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
                            {(currentUserPermissions.canEdit || currentUserPermissions.canDelete || currentUserPermissions.canPdf) && (
                              <td>
                                {currentUserPermissions.canEdit && (
                                  <>
                                    <button
                                      className="btn ghost sm"
                                      onClick={() => handleEditMachine(m.id)}
                                    >
                                      {t('Edit')}
                                    </button>{' '}
                                  </>
                                )}
                                {currentUserPermissions.canDelete && (
                                  <>
                                    <button
                                      className="btn red sm"
                                      onClick={() => handleDeleteMachine(m.id)}
                                    >
                                      {t('Delete')}
                                    </button>{' '}
                                  </>
                                )}
                                {currentUserPermissions.canPdf && (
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
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        )}

        {/* 4. ENTRY (RENEWAL) PAGE */}
        {canAccessPage('entry') && (
        <section className={`page ${activePage === 'entry' ? 'active' : ''}`} id="entry">
          {currentUserPermissions.canAdd && (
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
                    {(currentUserPermissions.canEdit || currentUserPermissions.canDelete) && <th>{t('Action')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {dbState.entries.filter(en => {
                    const c = getCustomer(en.customerId);
                    const m = getMachine(en.machineId);
                    const q = entrySearch.toLowerCase();
                    return `${c?.name || ''} ${m?.machineNo || ''} ${en.board}`.toLowerCase().includes(q);
                  }).length === 0 ? (
                    <tr><td colSpan={(currentUserPermissions.canEdit || currentUserPermissions.canDelete) ? 7 : 6} className="empty">{t('No entries')}</td></tr>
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
                            {(currentUserPermissions.canEdit || currentUserPermissions.canDelete) && (
                              <td>
                                {currentUserPermissions.canEdit && (
                                  <>
                                    <button
                                      className="btn ghost sm"
                                      onClick={() => handleEditEntry(en.id)}
                                    >
                                      {t('Edit')}
                                    </button>{' '}
                                  </>
                                )}
                                {currentUserPermissions.canDelete && (
                                  <button
                                    className="btn red sm"
                                    onClick={() => handleDeleteEntry(en.id)}
                                  >
                                    {t('Delete')}
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        )}

        {/* 5. REPORTS PAGE */}
        {canAccessPage('reports') && (
        <section className={`page ${activePage === 'reports' ? 'active' : ''}`} id="reports">
          <div className="panel">
            <div className="panelhead">
              <div><h2>{t('PDF & Reports')}</h2></div>
              {currentUserPermissions.canPdf && (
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
              )}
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

              {currentUserPermissions.canPdf && (
                <>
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
                </>
              )}
            </div>

            {/* Reports Table */}
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    {currentUserPermissions.canPdf && <th>{t('Select')}</th>}
                    <th>{t('Customer')}</th>
                    <th>{t('Machine no.')}</th>
                    <th>{t('Model')}</th>
                    <th>{t('Main Board ID')}</th>
                    <th>{t('Entry Date')}</th>
                    <th>{t('Expiry Date')}</th>
                    <th>{t('Days left')}</th>
                    {currentUserPermissions.canPdf && <th>PDF</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredReportItems.length === 0 ? (
                    <tr><td colSpan={currentUserPermissions.canPdf ? 9 : 7} className="empty">{t('No renewal entries')}</td></tr>
                  ) : (
                    filteredReportItems.map(x => {
                      const isChecked = reportCheckedMachines.includes(x.m.id);
                      const n = remaining(x.e.expiry);
                      return (
                        <tr key={x.m.id}>
                          {currentUserPermissions.canPdf && (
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
                          )}
                          <td>{x.c.name}</td>
                          <td>{x.m.machineNo}</td>
                          <td>{x.m.model || ''}</td>
                          <td>{x.e.board || x.m.board || ''}</td>
                          <td>{x.e.date}</td>
                          <td>{x.e.expiry}</td>
                          <td>{n < 0 ? t(`${Math.abs(n)} days overdue`) : n === 0 ? t('Expires today') : t(`${n} days left`)}</td>
                          {currentUserPermissions.canPdf && (
                            <td>
                              <button
                                className="btn ghost sm"
                                onClick={() => openPrintWindow('Machine Renewal Report', renderReportTableHtml([x]))}
                              >
                                PDF
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        )}

        {/* 6. SETTINGS PAGE */}
        {canAccessPage('settings') && (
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

          {/* User Management Section (Owner / Admin only) */}
          {currentUserPermissions.isOwnerOrAdmin && (
          <div className="panel">
            <div className="panelhead">
              <div>
                <h2>{t('User Management')}</h2>
                <div className="hint">Create users with Name, Email, Password, Role and control page/action permissions.</div>
              </div>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setUserEditId(null);
                  setUName('');
                  setUEmail('');
                  setUPassword('');
                  setURole('Staff');
                  setUPermissions(defaultPermissions);
                  setIsUserModalOpen(true);
                }}
              >
                + {t('Add User')}
              </button>
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Name')}</th>
                    <th>{t('Email')}</th>
                    <th>{t('Role')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(dbState.users || []).length === 0 ? (
                    <tr><td colSpan={4} className="empty">No users created yet.</td></tr>
                  ) : (
                    (dbState.users || []).map(u => (
                      <tr key={u.id}>
                        <td>{u.name}</td>
                        <td>{u.email}</td>
                        <td><span className="tag ok">{u.role}</span></td>
                        <td>
                          <button className="btn ghost sm" onClick={() => handleEditUser(u.id)}>{t('Edit')}</button>{' '}
                          <button className="btn red sm" onClick={() => handleDeleteUser(u.id)}>{t('Delete')}</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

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

          {/* Google Drive & Live Cloud Sync Configuration (Owner / Admin only) */}
          {currentUserPermissions.isOwnerOrAdmin && (
            <div className="panel">
              <h2>{t('Google Drive Backup & Sync')}</h2>
              <div style={{ marginTop: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px', marginBottom: '16px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '15px', fontWeight: 800 }}>
                      <span>
                        {isGoogleConnected
                          ? (isBn ? `অনার ব্যাকআপ অ্যাকাউন্ট সংযুক্ত (${configuredDriveEmail})` : `Owner Backup Connected (${configuredDriveEmail})`)
                          : isBackupAccountConfigured
                            ? (isBn ? `অনার ব্যাকআপ অ্যাকাউন্ট: ${configuredDriveEmail}` : `Owner Backup Account: ${configuredDriveEmail}`)
                            : (isBn ? `প্রধান ব্যাকআপ অ্যাকাউন্ট: ${configuredDriveEmail}` : `Main Backup Account: ${configuredDriveEmail}`)}
                      </span>
                      {(isGoogleConnected || currentUser) && (
                        <span className="tag ok" style={{ fontSize: '11px' }}>
                          {isGoogleConnected
                            ? (isBn ? 'ড্রাইভ সক্রিয়' : 'Drive Active')
                            : (isBn ? 'অটো ক্লাউড সিঙ্ক চালু' : 'Auto Cloud Sync Active')}
                        </span>
                      )}
                    </div>
                    <div className="hint" style={{ marginTop: '4px' }}>
                      {isGoogleConnected
                        ? (isBn
                            ? 'লাইভ ক্লাউড সিঙ্ক এবং আপনার Google Drive অ্যাকাউন্টে অটোমেটিক ব্যাকআপ এই ব্রাউজারে সক্রিয় রয়েছে।'
                            : 'Live real-time cloud sync and automatic backup to your Google Drive are active.')
                        : (isBn
                            ? 'মালিক বা ইউজার (Staff) যেকোনো ব্রাউজার থেকে কাজ করলে ডেটা অটোমেটিক মালিকের ক্লাউড ডাটাবেসে সেভ হয় এবং মালিকের Google Drive-এ ব্যাকআপ হয়। এই ব্রাউজার থেকে সরাসরি Drive ফাইল আপলোড/রিস্টোর করতে চাইলে একবার নিচে যাচাই করুন।'
                            : 'All work by Owner or Staff from any browser automatically saves to the Owner Cloud Database and backs up to the Owner Google Drive. Verify Google below only if you want to upload or restore Drive files directly from this browser.')}
                    </div>
                  </div>
                  {isGoogleConnected ? (
                    <button className="btn ghost sm" onClick={handleGoogleSignOut}>
                      {t('Sign Out')}
                    </button>
                  ) : (
                    <button className="gsi-material-button" onClick={() => handleGoogleSignIn(false)}>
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
                        <span className="gsi-material-button-contents">
                          {isBn ? 'এই ব্রাউজারে Google যাচাই করুন' : t('Sign in with Google')}
                        </span>
                      </div>
                    </button>
                  )}
                </div>
                {authError && !isGoogleConnected && (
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
          )}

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

          {/* Security Password Form (Owner / Admin only) */}
          {currentUserPermissions.isOwnerOrAdmin && (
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
          )}

          {/* Local Backup & Restore */}
          <div className="panel">
            <h2>{t('Backup & Restore')} (Offline / JSON)</h2>
            <div className="rowactions">
              <button className="btn green" type="button" onClick={handleDownloadLocalBackup}>
                {t('Download Backup')}
              </button>
              {(currentUserPermissions.isOwnerOrAdmin || (currentUserPermissions.canAdd && currentUserPermissions.canEdit)) && (
                <>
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
                </>
              )}
            </div>
          </div>
        </section>
        )}

        {/* 7. RECYCLE BIN PAGE */}
        {canAccessPage('recycle') && (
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
                    {(currentUserPermissions.canAdd || currentUserPermissions.canEdit || currentUserPermissions.canDelete) && <th>{t('Action')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {dbState.trash.length === 0 ? (
                    <tr><td colSpan={(currentUserPermissions.canAdd || currentUserPermissions.canEdit || currentUserPermissions.canDelete) ? 4 : 3} className="empty">{t('The recycle bin is empty')}</td></tr>
                  ) : (
                    dbState.trash.map(tr => (
                      <tr key={tr.id}>
                        <td>{tr.type}</td>
                        <td>{tr.label}</td>
                        <td>{tr.deleted}</td>
                        {(currentUserPermissions.canAdd || currentUserPermissions.canEdit || currentUserPermissions.canDelete) && (
                          <td>
                            {(currentUserPermissions.canAdd || currentUserPermissions.canEdit) && (
                              <>
                                <button
                                  className="btn green sm"
                                  onClick={() => handleRestoreTrash(tr.id)}
                                >
                                  {t('Restore')}
                                </button>{' '}
                              </>
                            )}
                            {currentUserPermissions.canDelete && (
                              <button
                                className="btn red sm"
                                onClick={() => handlePermanentDelete(tr.id)}
                              >
                                {t('Delete Forever')}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        )}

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

        {/* User Modal */}
        {isUserModalOpen && (
          <div className="modalback show" onClick={(e) => { if (e.target === e.currentTarget) setIsUserModalOpen(false); }}>
            <div className="modal entrymodal" style={{ maxWidth: '600px' }}>
              <div className="panelhead">
                <div><h2>{userEditId ? t('Edit User') : t('Add User')}</h2></div>
                <button type="button" className="btn ghost sm" onClick={() => setIsUserModalOpen(false)}>✕</button>
              </div>
              <form onSubmit={handleSaveUser}>
                <div className="formgrid">
                  <div className="field">
                    <label>{t('Name')} *</label>
                    <input value={uName} onChange={(e) => setUName(e.target.value)} required placeholder="User Full Name" />
                  </div>
                  <div className="field">
                    <label>{t('Email')} (Gmail) *</label>
                    <input value={uEmail} onChange={(e) => setUEmail(e.target.value)} type="email" required placeholder="user@gmail.com" />
                  </div>
                  <div className="field">
                    <label>{t('Password')} *</label>
                    <input value={uPassword} onChange={(e) => setUPassword(e.target.value)} type="password" required placeholder="••••••••" />
                  </div>
                  <div className="field">
                    <label>{t('Role')}</label>
                    <select
                      value={uRole}
                      onChange={(e) => {
                        const roleVal = e.target.value;
                        setURole(roleVal);
                        if (roleVal === 'Admin') {
                          setUPermissions(defaultPermissions);
                        }
                      }}
                    >
                      <option value="Admin">Admin</option>
                      <option value="Staff">Staff</option>
                      <option value="Operator">Operator</option>
                      <option value="Custom">Custom Role</option>
                    </select>
                  </div>

                  <div className="field full" style={{ marginTop: '10px' }}>
                    <label style={{ fontWeight: 800, marginBottom: '8px', display: 'block' }}>Page Access Permissions</label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                      {Object.keys(uPermissions.pages).map(pageKey => (
                        <label key={pageKey} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '14px', textTransform: 'capitalize' }}>
                          <input
                            type="checkbox"
                            className="checkbox"
                            style={{ width: '16px', height: '16px', margin: 0, flexShrink: 0 }}
                            checked={(uPermissions.pages as any)[pageKey]}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setUPermissions(prev => ({
                                ...prev,
                                pages: { ...prev.pages, [pageKey]: checked }
                              }));
                            }}
                          />
                          <span>{pageKey}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="field full" style={{ marginTop: '10px' }}>
                    <label style={{ fontWeight: 800, marginBottom: '8px', display: 'block' }}>Action Permissions (Add, Edit, Delete, PDF)</label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                      {Object.keys(uPermissions.actions).map(actionKey => (
                        <label key={actionKey} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '14px', textTransform: 'uppercase' }}>
                          <input
                            type="checkbox"
                            className="checkbox"
                            style={{ width: '16px', height: '16px', margin: 0, flexShrink: 0 }}
                            checked={(uPermissions.actions as any)[actionKey]}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setUPermissions(prev => ({
                                ...prev,
                                actions: { ...prev.actions, [actionKey]: checked }
                              }));
                            }}
                          />
                          <span>{actionKey}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="rowactions" style={{ marginTop: '20px' }}>
                  <button className="btn" type="submit">{t('Save User')}</button>
                  <button className="btn ghost" type="button" onClick={() => setIsUserModalOpen(false)}>{t('Cancel')}</button>
                </div>
              </form>
            </div>
          </div>
        )}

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

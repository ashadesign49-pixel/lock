export interface Customer {
  id: string;
  name: string;
  company?: string;
  phone: string;
  address?: string;
  updatedAt?: string;
}

export interface Machine {
  id: string;
  customerId: string;
  machineNo: string;
  model: string;
  board: string;
  password?: string;
  updatedAt?: string;
}

export interface Entry {
  id: string;
  machineId: string;
  customerId: string;
  board: string;
  password: string;
  days: number;
  date: string;
  expiry: string;
  note?: string;
  created: string;
}

export interface TrashItem {
  id: string;
  type: 'Customer' | 'Machine' | 'Renewal';
  label: string;
  item: any;
  deleted: string;
}

export interface UserPermissions {
  pages: {
    dashboard: boolean;
    customers: boolean;
    machines: boolean;
    entry: boolean;
    reports: boolean;
    settings: boolean;
  };
  actions: {
    add: boolean;
    edit: boolean;
    delete: boolean;
    pdf: boolean;
  };
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: 'Admin' | 'Staff' | 'Operator' | string;
  permissions: UserPermissions;
  createdAt: string;
}

export interface Settings {
  name?: string;
  phone?: string;
  address?: string;
  other?: string;
  lang?: 'en' | 'bn';
  ownerEmail?: string;
  ownerName?: string;
  driveAccountEmail?: string;
  adminPassword?: string;
  autoBackupDrive?: boolean;
  lastDriveBackupTime?: string;
  lastDriveBackupFile?: string;
  lastDriveBackupIso?: string;
  lastDataChangedAt?: string;
}

export interface StitchCareDB {
  customers: Customer[];
  machines: Machine[];
  entries: Entry[];
  trash: TrashItem[];
  users: UserAccount[];
  settings: Settings;
  adminPassword?: string;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
}

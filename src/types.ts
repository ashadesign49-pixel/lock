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

export interface Settings {
  name?: string;
  phone?: string;
  address?: string;
  other?: string;
  lang?: 'en' | 'bn';
  adminPassword?: string;
  autoBackupDrive?: boolean;
  lastDriveBackupTime?: string;
  lastDriveBackupFile?: string;
}

export interface StitchCareDB {
  customers: Customer[];
  machines: Machine[];
  entries: Entry[];
  trash: TrashItem[];
  settings: Settings;
  adminPassword?: string;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
}

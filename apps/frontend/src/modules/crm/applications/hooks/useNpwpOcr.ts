/** NPWP scan pop-up: whether it is open and how its result is applied to the application customer draft. */
import {useState} from 'react';

export interface NpwpOcrExtract {
  npwp?: string;
  npwpNumber?: string;
  nama?: string;
  nik?: string;
  alamat?: string;
  kelurahanKecamatan?: string;
  kotaProvinsi?: string;
  kpp?: string;
  tanggalTerdaftar?: string;
  customFields?: Record<string, unknown>;
  sourceFileName?: string;
  tempKey?: string;
}

export function useNpwpOcr({
  customerLocked,
  customerCategory,
  setCustomerCategory,
  setCustomerDraft,
  setDraft,
}: {
  /** The application exists: a scan leaves the Customer Category as it is. */
  customerLocked: boolean;
  customerCategory: string;
  setCustomerCategory: (v: string) => void;
  setCustomerDraft: (fn: (prev: any) => any) => void;
  setDraft: (fn: (prev: any) => any) => void;
}) {
  const [npwpOcrOpen, setNpwpOcrOpen] = useState(false);

  const handleApplyNpwpOcr = (extracted: NpwpOcrExtract) => {
    const npwpVal = (extracted.npwp || extracted.npwpNumber || '').replace(/\D/g, '').slice(0, 16);
    if (npwpVal) {
      setCustomerDraft((prev: any) => ({
        ...prev,
        npwp: npwpVal,
      }));
    }
    setDraft((prev: any) => ({
      ...prev,
      ...(npwpVal
        ? {
            customer: {
              ...(prev.customer || {}),
              npwp: npwpVal,
            },
          }
        : {}),
      npwpPerusahaan: extracted,
    }));
    if (customerCategory === 'EXISTING' && !customerLocked) {
      setCustomerCategory('NEW');
    }
  };

  return {npwpOcrOpen, setNpwpOcrOpen, handleApplyNpwpOcr};
}

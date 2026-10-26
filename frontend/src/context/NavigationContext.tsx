import React, { createContext, useContext, useState, useEffect } from 'react';

export type SidebarMode = 'dynamic' | 'expanded';

interface NavigationContextType {
  sidebarMode: SidebarMode;
  setSidebarMode: (mode: SidebarMode) => void;
  isHovered: boolean;
  setIsHovered: (hovered: boolean) => void;
  effectiveExpanded: boolean;
  labName: string;
  setLabName: (name: string) => void;
  branchName: string;
  setBranchName: (branch: string) => void;
  labAddress: string;
  setLabAddress: (address: string) => void;
  labPhone: string;
  setLabPhone: (phone: string) => void;
  labTaxNumber: string;
  setLabTaxNumber: (taxNum: string) => void;
  receiptMessage: string;
  setReceiptMessage: (msg: string) => void;
  labLogo: string;
  setLabLogo: (logo: string) => void;
}

const NavigationContext = createContext<NavigationContextType>({
  sidebarMode: 'dynamic',
  setSidebarMode: () => {},
  isHovered: false,
  setIsHovered: () => {},
  effectiveExpanded: false,
  labName: 'Al-Amal Diagnostic Laboratories',
  setLabName: () => {},
  branchName: 'Main Branch',
  setBranchName: () => {},
  labAddress: '12 El-Tahrir St, Medical Tower, Cairo',
  setLabAddress: () => {},
  labPhone: '+20 155 224 0893',
  setLabPhone: () => {},
  labTaxNumber: 'TRN-948201-EG',
  setLabTaxNumber: () => {},
  receiptMessage: 'Please keep this receipt and present it when collecting your laboratory results.',
  setReceiptMessage: () => {},
  labLogo: '',
  setLabLogo: () => {},
});

export const NavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [sidebarMode, setSidebarModeState] = useState<SidebarMode>(() => {
    try {
      const saved = localStorage.getItem('isislab_sidebar_mode');
      return saved === 'expanded' ? 'expanded' : 'dynamic';
    } catch {
      return 'dynamic';
    }
  });

  const [isHovered, setIsHovered] = useState<boolean>(false);

  const [labName, setLabNameState] = useState<string>(() => {
    try {
      return localStorage.getItem('isislab_lab_name') || 'Al-Amal Diagnostic Laboratories';
    } catch {
      return 'Al-Amal Diagnostic Laboratories';
    }
  });

  const [branchName, setBranchNameState] = useState<string>(() => {
    try {
      return localStorage.getItem('isislab_branch_name') || 'Main Branch (الفرع الرئيسي)';
    } catch {
      return 'Main Branch (الفرع الرئيسي)';
    }
  });

  const [labAddress, setLabAddressState] = useState<string>(() => {
    try {
      return localStorage.getItem('isislab_lab_address') || '12 El-Tahrir St, Medical Tower, Cairo';
    } catch {
      return '12 El-Tahrir St, Medical Tower, Cairo';
    }
  });

  const [labPhone, setLabPhoneState] = useState<string>(() => {
    try {
      return localStorage.getItem('isislab_lab_phone') || '+20 155 224 0893';
    } catch {
      return '+20 155 224 0893';
    }
  });

  const [labTaxNumber, setLabTaxNumberState] = useState<string>(() => {
    try {
      return localStorage.getItem('isislab_lab_tax_id') || 'TRN-948201-EG';
    } catch {
      return 'TRN-948201-EG';
    }
  });

  const [receiptMessage, setReceiptMessageState] = useState<string>(() => {
    try {
      return localStorage.getItem('isislab_receipt_message') || 'Please keep this receipt and present it when collecting your laboratory results.';
    } catch {
      return 'Please keep this receipt and present it when collecting your laboratory results.';
    }
  });

  const [labLogo, setLabLogoState] = useState<string>(() => {
    try {
      return localStorage.getItem('isislab_lab_logo') || '';
    } catch {
      return '';
    }
  });

  const setSidebarMode = (mode: SidebarMode) => {
    setSidebarModeState(mode);
    try {
      localStorage.setItem('isislab_sidebar_mode', mode);
      window.dispatchEvent(new Event('isislab_sidebar_mode_changed'));
    } catch {
      // Ignore in restricted environments
    }
  };

  const setLabName = (name: string) => {
    setLabNameState(name);
    try {
      localStorage.setItem('isislab_lab_name', name);
      window.dispatchEvent(new Event('isislab_lab_profile_changed'));
    } catch {
      // Ignore in restricted environments
    }
  };

  const setBranchName = (branch: string) => {
    setBranchNameState(branch);
    try {
      localStorage.setItem('isislab_branch_name', branch);
      window.dispatchEvent(new Event('isislab_lab_profile_changed'));
    } catch {
      // Ignore in restricted environments
    }
  };

  const setLabAddress = (address: string) => {
    setLabAddressState(address);
    try {
      localStorage.setItem('isislab_lab_address', address);
      window.dispatchEvent(new Event('isislab_lab_profile_changed'));
    } catch {
      // Ignore
    }
  };

  const setLabPhone = (phone: string) => {
    setLabPhoneState(phone);
    try {
      localStorage.setItem('isislab_lab_phone', phone);
      window.dispatchEvent(new Event('isislab_lab_profile_changed'));
    } catch {
      // Ignore
    }
  };

  const setLabTaxNumber = (taxNum: string) => {
    setLabTaxNumberState(taxNum);
    try {
      localStorage.setItem('isislab_lab_tax_id', taxNum);
      window.dispatchEvent(new Event('isislab_lab_profile_changed'));
    } catch {
      // Ignore
    }
  };

  const setReceiptMessage = (msg: string) => {
    setReceiptMessageState(msg);
    try {
      localStorage.setItem('isislab_receipt_message', msg);
      window.dispatchEvent(new Event('isislab_lab_profile_changed'));
    } catch {
      // Ignore
    }
  };

  const setLabLogo = (logo: string) => {
    setLabLogoState(logo);
    try {
      localStorage.setItem('isislab_lab_logo', logo);
      window.dispatchEvent(new Event('isislab_lab_profile_changed'));
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    const handleStorageChange = () => {
      try {
        const savedMode = localStorage.getItem('isislab_sidebar_mode');
        if (savedMode === 'expanded' || savedMode === 'dynamic') {
          setSidebarModeState(savedMode);
        }
        const savedLab = localStorage.getItem('isislab_lab_name');
        if (savedLab) setLabNameState(savedLab);
        const savedBranch = localStorage.getItem('isislab_branch_name');
        if (savedBranch) setBranchNameState(savedBranch);
        const savedAddress = localStorage.getItem('isislab_lab_address');
        if (savedAddress !== null) setLabAddressState(savedAddress);
        const savedPhone = localStorage.getItem('isislab_lab_phone');
        if (savedPhone !== null) setLabPhoneState(savedPhone);
        const savedTax = localStorage.getItem('isislab_lab_tax_id');
        if (savedTax !== null) setLabTaxNumberState(savedTax);
        const savedMsg = localStorage.getItem('isislab_receipt_message');
        if (savedMsg !== null) setReceiptMessageState(savedMsg);
        const savedLogo = localStorage.getItem('isislab_lab_logo');
        if (savedLogo !== null) setLabLogoState(savedLogo);
      } catch {
        // Ignore
      }
    };

    window.addEventListener('isislab_sidebar_mode_changed', handleStorageChange);
    window.addEventListener('isislab_lab_profile_changed', handleStorageChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('isislab_sidebar_mode_changed', handleStorageChange);
      window.removeEventListener('isislab_lab_profile_changed', handleStorageChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const effectiveExpanded = sidebarMode === 'expanded' || isHovered;

  return (
    <NavigationContext.Provider
      value={{
        sidebarMode,
        setSidebarMode,
        isHovered,
        setIsHovered,
        effectiveExpanded,
        labName,
        setLabName,
        branchName,
        setBranchName,
        labAddress,
        setLabAddress,
        labPhone,
        setLabPhone,
        labTaxNumber,
        setLabTaxNumber,
        receiptMessage,
        setReceiptMessage,
        labLogo,
        setLabLogo,
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
};

export const useNavigation = () => useContext(NavigationContext);

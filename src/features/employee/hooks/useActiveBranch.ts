import { useState, useEffect, useRef } from 'react';

export interface ActiveBranch {
  id: string;
  name: string;
}

const ACTIVE_BRANCH_STORAGE_KEY = 'mtgrms_active_branch';

function readStoredActiveBranch(): ActiveBranch | null {
  try {
    const stored = localStorage.getItem(ACTIVE_BRANCH_STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Đọc và lắng nghe thay đổi chi nhánh đang chọn từ StoreOwnerLayout (BranchSelectorDropdown).
 */
export function useActiveBranch(onBranchChange?: (branch: ActiveBranch) => void): ActiveBranch | null {
  const [activeBranch, setActiveBranch] = useState<ActiveBranch | null>(readStoredActiveBranch);
  const onChangeRef = useRef(onBranchChange);
  onChangeRef.current = onBranchChange;

  useEffect(() => {
    const handleBranchChanged = (e: Event) => {
      const customEvent = e as CustomEvent<ActiveBranch>;
      if (customEvent.detail) {
        setActiveBranch(customEvent.detail);
        onChangeRef.current?.(customEvent.detail);
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === ACTIVE_BRANCH_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setActiveBranch(parsed);
          onChangeRef.current?.(parsed);
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('mtgrms:branch-changed', handleBranchChanged);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('mtgrms:branch-changed', handleBranchChanged);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  return activeBranch;
}

import React, { useState, useEffect, useRef, useMemo } from 'react';
import type { Employee, Branch, AllowanceItem, SalaryType } from '../../../types';
import { employeeApi } from '../../../api/employeeApi';
import { mapFormToCreatePayload } from '../../../lib/employeeMapper';
import { extractDescriptorFromImage } from '../../../lib/faceIdService';
import { getVietnamTodayIso } from '../../../lib/vietnamTime';
import {
  PREDEFINED_BANKS,
  readFileAsDataUrl,
  validateFullName,
  validatePhone,
  findDuplicateNameWarning,
  validateDateOfBirthAndStartDate,
  validateAllowances,
  validateCitizenId,
  validateEmployeeCode,
  validateEmail,
  validateBaseSalary,
  validateInsuranceBaseSalary,
  validateOtWeekday,
  validateOtSunday,
  validateNote,
  validateAddress,
  validateBankAccountNumber,
  validateBankAccountHolder,
} from './employeeFormValidators';

export interface UseEmployeeFormParams {
  isOpen: boolean;
  onClose: () => void;
  employee?: Employee | null;
  onSave: (employee: Employee, isAddNew?: boolean, warning?: string) => void;
  branches: Branch[];
  existingEmployees?: Employee[];
}

export function useEmployeeForm({
  isOpen,
  onClose,
  employee,
  onSave,
  branches,
  existingEmployees = [],
}: UseEmployeeFormParams) {
  const [activeTab, setActiveTab] = useState<'info' | 'salary'>('info');

  // Sub-modals
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [showCreateAllowance, setShowCreateAllowance] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form states - Tab 1: Thông tin
  const [fullName, setFullName] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [faceDescriptor, setFaceDescriptor] = useState<string | null>(null);
  const [faceImageUrls, setFaceImageUrls] = useState<string[]>([]);
  const [faceDescriptorsList, setFaceDescriptorsList] = useState<number[][]>([]);
  const [faceScanStatus, setFaceScanStatus] = useState<'idle' | 'scanning' | 'success' | 'warning'>('idle');
  const [faceScanMessage, setFaceScanMessage] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const trainingInputRef = useRef<HTMLInputElement>(null);
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [citizenId, setCitizenId] = useState('');
  const [address, setAddress] = useState('');

  // Work info
  const [startDate, setStartDate] = useState('');
  const [workingBranchId, setWorkingBranchId] = useState<string>('');
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [note, setNote] = useState('');

  // Bank info
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankSelect, setBankSelect] = useState('Techcombank');
  const [customBankName, setCustomBankName] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');

  // Tab 2: Lương
  const [salaryType, setSalaryType] = useState<SalaryType>('monthly');
  const [baseSalary, setBaseSalary] = useState<number | ''>('');
  const [hasLaborContract, setHasLaborContract] = useState<boolean>(false);
  const [insuranceBaseSalary, setInsuranceBaseSalary] = useState<number | ''>('');
  const [otWeekday, setOtWeekday] = useState('');
  const [otSunday, setOtSunday] = useState('');
  const [otDayOff, setOtDayOff] = useState('');
  const [otHoliday, setOtHoliday] = useState('300%');
  const [enableAllowance, setEnableAllowance] = useState(false);
  const [allowances, setAllowances] = useState<AllowanceItem[]>([]);

  // Inline validation state
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [hasSubmitted, setHasSubmitted] = useState(false);

  const markTouched = (field: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  // Sync when opening or editing
  useEffect(() => {
    if (employee) {
      setFullName(employee.fullName || '');
      setEmployeeCode(employee.employeeCode || '');
      setPhone(employee.phone || '');
      setEmail(employee.email || '');
      setAvatarUrl(employee.avatarUrl || '');
      setFaceDescriptor(employee.faceDescriptor || null);

      let initialImages: string[] = [];
      if (employee.faceImageUrls) {
        try {
          if (Array.isArray(employee.faceImageUrls)) {
            initialImages = employee.faceImageUrls;
          } else if (typeof employee.faceImageUrls === 'string') {
            if (employee.faceImageUrls.startsWith('[')) {
              initialImages = JSON.parse(employee.faceImageUrls);
            } else {
              initialImages = [employee.faceImageUrls];
            }
          }
        } catch {
          initialImages = [];
        }
      }
      if (initialImages.length === 0 && employee.avatarUrl) {
        initialImages = [employee.avatarUrl];
      }
      setFaceImageUrls(initialImages);

      let initialDescriptors: number[][] = [];
      if (employee.faceDescriptor) {
        try {
          const parsed = JSON.parse(employee.faceDescriptor);
          if (Array.isArray(parsed)) {
            if (parsed.length > 0 && Array.isArray(parsed[0])) {
              initialDescriptors = parsed as number[][];
            } else if (parsed.length === 128 && typeof parsed[0] === 'number') {
              initialDescriptors = [parsed as number[]];
            }
          }
        } catch {
          initialDescriptors = [];
        }
      }
      setFaceDescriptorsList(initialDescriptors);

      if (initialDescriptors.length > 0) {
        setFaceScanStatus('success');
        setFaceScanMessage(`Đã kích hoạt FaceID (${initialDescriptors.length} mẫu khuôn mặt)`);
      } else {
        setFaceScanStatus('idle');
        setFaceScanMessage(null);
      }

      setGender(employee.gender || 'male');
      setDateOfBirth(employee.dateOfBirth || '');
      setCitizenId(employee.citizenId || '');
      setAddress(employee.address || '');

      setStartDate(employee.startDate || '');
      const initBranchId =
        employee.salaryBranchId ||
        (employee.workingBranchIds && employee.workingBranchIds[0]) ||
        (branches[0]?.id || '');
      setWorkingBranchId(initBranchId);
      setUserId(employee.userId || '');
      setUserName(employee.userName || '');
      setUserPassword('');
      setNote(employee.note || '');

      setBankAccountNumber(employee.bankAccountNumber || '');
      const empBank = employee.bankName || '';
      if (empBank && PREDEFINED_BANKS.some((b) => b.value === empBank)) {
        setBankSelect(empBank);
        setCustomBankName('');
      } else if (empBank) {
        setBankSelect('OTHER');
        setCustomBankName(empBank);
      } else {
        setBankSelect('Techcombank');
        setCustomBankName('');
      }
      setBankAccountHolder(employee.bankAccountHolder || '');

      if (employee.salaryConfig) {
        setSalaryType(employee.salaryConfig.salaryType);
        setBaseSalary(employee.salaryConfig.baseSalary ?? '');
        setHasLaborContract(Boolean(employee.salaryConfig.hasLaborContract));
        setInsuranceBaseSalary(employee.salaryConfig.insuranceBaseSalary ?? '');
        setOtWeekday(employee.salaryConfig.otWeekday || '');
        setOtSunday(employee.salaryConfig.otSunday || '');
        setOtDayOff(employee.salaryConfig.otDayOff || '');
        setOtHoliday(employee.salaryConfig.otHoliday);
        const empAllowances = employee.salaryConfig.allowances || [];
        setAllowances(empAllowances);
        setEnableAllowance(empAllowances.length > 0);
      }
    } else {
      setFullName('');
      setEmployeeCode('');
      setPhone('');
      setEmail('');
      setAvatarUrl('');
      setFaceDescriptor(null);
      setFaceImageUrls([]);
      setFaceDescriptorsList([]);
      setFaceScanStatus('idle');
      setFaceScanMessage(null);
      setGender('male');
      setDateOfBirth('');
      setCitizenId('');
      setAddress('');

      setStartDate(getVietnamTodayIso());
      setWorkingBranchId(branches[0]?.id || '');
      setUserId('');
      setUserName('');
      setUserPassword('');
      setNote('');

      setBankAccountNumber('');
      setBankSelect('Techcombank');
      setCustomBankName('');
      setBankAccountHolder('');

      setSalaryType('monthly');
      setBaseSalary('');
      setHasLaborContract(false);
      setInsuranceBaseSalary('');
      setOtWeekday('');
      setOtSunday('');
      setOtDayOff('');
      setAllowances([]);
      setEnableAllowance(false);
    }
    setFormError(null);
    setIsSubmitting(false);
    setTouched({});
    setHasSubmitted(false);
  }, [employee, branches, isOpen]);

  // Real-time Inline Errors
  const fullNameError = useMemo(() => validateFullName(fullName), [fullName]);
  const phoneError = useMemo(() => validatePhone(phone), [phone]);
  const duplicateNameWarning = useMemo(
    () => findDuplicateNameWarning(fullName, existingEmployees, employee?.id),
    [fullName, existingEmployees, employee?.id]
  );
  const dateOfBirthAndStartDateError = useMemo(
    () => validateDateOfBirthAndStartDate(dateOfBirth, startDate),
    [dateOfBirth, startDate]
  );
  const allowancesError = useMemo(
    () => validateAllowances(enableAllowance, allowances),
    [enableAllowance, allowances]
  );
  const citizenIdError = useMemo(() => validateCitizenId(citizenId), [citizenId]);
  const employeeCodeError = useMemo(() => validateEmployeeCode(employeeCode), [employeeCode]);
  const emailError = useMemo(() => validateEmail(email), [email]);
  const baseSalaryError = useMemo(() => validateBaseSalary(baseSalary), [baseSalary]);
  const insuranceBaseSalaryError = useMemo(
    () => validateInsuranceBaseSalary(salaryType, hasLaborContract, insuranceBaseSalary, baseSalary),
    [salaryType, hasLaborContract, insuranceBaseSalary, baseSalary]
  );
  const otWeekdayError = useMemo(() => validateOtWeekday(otWeekday), [otWeekday]);
  const otSundayError = useMemo(() => validateOtSunday(otSunday), [otSunday]);
  const noteError = useMemo(() => validateNote(note), [note]);
  const addressError = useMemo(() => validateAddress(address), [address]);
  const bankAccountNumberError = useMemo(
    () => validateBankAccountNumber(bankAccountNumber),
    [bankAccountNumber]
  );
  const bankAccountHolderError = useMemo(
    () => validateBankAccountHolder(bankAccountHolder),
    [bankAccountHolder]
  );

  // Branch selector dropdown state
  const [isBranchDropdownOpen, setIsBranchDropdownOpen] = useState(false);
  const [branchSearchKeyword, setBranchSearchKeyword] = useState('');
  const branchDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(event.target as Node)) {
        setIsBranchDropdownOpen(false);
      }
    };

    if (isBranchDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isBranchDropdownOpen]);

  const filteredBranches = branches.filter((b) =>
    b.name.toLowerCase().includes(branchSearchKeyword.trim().toLowerCase())
  );

  const handleSelectBranch = (branchId: string) => {
    setWorkingBranchId(branchId);
    setIsBranchDropdownOpen(false);
    setBranchSearchKeyword('');
  };

  // Avatar & FaceID handlers
  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setFormError('Kích thước ảnh đại diện không được vượt quá 5MB.');
      return;
    }

    try {
      setIsUploadingAvatar(true);
      setFormError(null);
      setFaceScanStatus('scanning');
      setFaceScanMessage('Đang đọc ảnh và trích xuất vector khuôn mặt...');
      const localDataUrl = await readFileAsDataUrl(file);
      setAvatarUrl(localDataUrl);

      try {
        const img = new Image();
        img.src = localDataUrl;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        const descriptor = await extractDescriptorFromImage(img);
        if (descriptor && descriptor.length === 128) {
          const remainingUrls = faceImageUrls.filter((u) => u !== localDataUrl);
          const newUrls = [localDataUrl, ...remainingUrls].slice(0, 4);
          const newDescriptors = [descriptor, ...faceDescriptorsList.slice(1)].slice(0, 4);

          setFaceImageUrls(newUrls);
          setFaceDescriptorsList(newDescriptors);
          setFaceDescriptor(JSON.stringify(newDescriptors));
          setFaceScanStatus('success');
          setFaceScanMessage(`Đã nhận diện FaceID thành công (${newDescriptors.length} mẫu khuôn mặt).`);
        } else {
          setFaceScanStatus('warning');
          setFaceScanMessage('Không phát hiện khuôn mặt rõ ràng trong ảnh đại diện. Vui lòng chọn ảnh chụp thẳng, rõ nét.');
        }
      } catch (scanErr) {
        console.warn('Lỗi trích xuất khuôn mặt từ avatar:', scanErr);
        setFaceScanStatus('warning');
        setFaceScanMessage('Không thể trích xuất FaceID từ ảnh này.');
      }
    } catch (err: any) {
      setFormError(err?.message || 'Không thể đọc ảnh đại diện. Vui lòng thử lại.');
      setFaceScanStatus('idle');
      setFaceScanMessage(null);
    } finally {
      setIsUploadingAvatar(false);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    }
  };

  const handleTrainingImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (faceImageUrls.length >= 4) {
      setFormError('Hệ thống chỉ hỗ trợ tối đa 4 ảnh mẫu huấn luyện FaceID.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setFormError('Kích thước ảnh không được vượt quá 5MB.');
      return;
    }

    try {
      setIsUploadingAvatar(true);
      setFormError(null);
      setFaceScanStatus('scanning');
      setFaceScanMessage('Đang đọc ảnh mẫu và trích xuất vector khuôn mặt...');
      const localDataUrl = await readFileAsDataUrl(file);

      try {
        const img = new Image();
        img.src = localDataUrl;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        const descriptor = await extractDescriptorFromImage(img);
        if (descriptor && descriptor.length === 128) {
          const newUrls = [...faceImageUrls, localDataUrl].slice(0, 4);
          const newDescriptors = [...faceDescriptorsList, descriptor].slice(0, 4);
          if (!avatarUrl) {
            setAvatarUrl(localDataUrl);
          }
          setFaceImageUrls(newUrls);
          setFaceDescriptorsList(newDescriptors);
          setFaceDescriptor(JSON.stringify(newDescriptors));
          setFaceScanStatus('success');
          setFaceScanMessage(`Đã thêm mẫu FaceID thành công (${newDescriptors.length}/4 mẫu).`);
        } else {
          setFormError('Không phát hiện khuôn mặt rõ nét trong ảnh mẫu này. Vui lòng chọn góc mặt rõ ràng hơn.');
          setFaceScanStatus('warning');
          setFaceScanMessage('Ảnh mẫu không nhận diện được khuôn mặt.');
        }
      } catch (scanErr) {
        console.warn('Lỗi trích xuất khuôn mặt từ ảnh mẫu:', scanErr);
        setFormError('Không thể trích xuất đặc trưng khuôn mặt từ ảnh này.');
      }
    } catch (err: any) {
      setFormError(err?.message || 'Không thể đọc ảnh mẫu.');
    } finally {
      setIsUploadingAvatar(false);
      if (trainingInputRef.current) {
        trainingInputRef.current.value = '';
      }
    }
  };

  const handleRemoveTrainingImage = (index: number) => {
    const removedUrl = faceImageUrls[index];
    const newUrls = faceImageUrls.filter((_, i) => i !== index);
    const newDescriptors = faceDescriptorsList.filter((_, i) => i !== index);

    setFaceImageUrls(newUrls);
    setFaceDescriptorsList(newDescriptors);

    if (avatarUrl === removedUrl) {
      setAvatarUrl(newUrls.length > 0 ? newUrls[0] : '');
    }

    if (newDescriptors.length > 0) {
      setFaceDescriptor(JSON.stringify(newDescriptors));
      setFaceScanStatus('success');
      setFaceScanMessage(`Còn lại ${newDescriptors.length} mẫu khuôn mặt FaceID`);
    } else {
      setFaceDescriptor(null);
      setFaceScanStatus('idle');
      setFaceScanMessage(null);
    }
  };

  const handleRemoveAvatar = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (faceImageUrls.length > 1) {
      handleRemoveTrainingImage(0);
    } else {
      setAvatarUrl('');
      setFaceDescriptor(null);
      setFaceImageUrls([]);
      setFaceDescriptorsList([]);
      setFaceScanStatus('idle');
      setFaceScanMessage(null);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    }
  };

  // Allowance handlers
  const handleAllowanceNameChange = (id: string, name: string) => {
    setAllowances(allowances.map((item) => (item.id === id ? { ...item, name } : item)));
  };

  const handleAllowanceAmountChange = (id: string, amount: number) => {
    setAllowances(allowances.map((item) => (item.id === id ? { ...item, amount } : item)));
  };

  const handleAllowanceToggle = (id: string) => {
    setAllowances(
      allowances.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item))
    );
  };

  const handleDeleteAllowance = (id: string) => {
    setAllowances(allowances.filter((item) => item.id !== id));
  };

  const handleAddAllowanceRow = () => {
    setEnableAllowance(true);
    const newAl: AllowanceItem = {
      id: `al_${Date.now()}`,
      name: '',
      type: 'monthly',
      amount: 0,
      enabled: true,
    };
    setAllowances((prev) => [...prev, newAl]);
  };

  const totalAllowances = enableAllowance
    ? allowances
        .filter((a) => a.enabled)
        .reduce((sum, a) => sum + (Number(a.amount) || 0), 0)
    : 0;

  const handleAddAllowanceSuccess = (newAl: AllowanceItem) => {
    setAllowances([...allowances, newAl]);
  };

  const handleCreateUserSuccess = (user: { id: string; username: string; password?: string }) => {
    setUserId(user.id);
    setUserName(user.username);
    if (user.password) {
      setUserPassword(user.password);
    }
  };

  const handleSave = async (isAddNew: boolean = false) => {
    setHasSubmitted(true);
    setFormError(null);

    if (isUploadingAvatar) {
      setFormError('Ảnh đại diện đang được xử lý, vui lòng chờ trong giây lát!');
      return;
    }

    const infoErrors: Array<string | null> = [
      fullNameError,
      phoneError,
      citizenIdError,
      employeeCodeError,
      emailError,
      addressError,
      noteError,
      bankAccountNumberError,
      bankAccountHolderError,
      bankSelect === 'OTHER' && !customBankName.trim() ? 'Vui lòng nhập tên ngân hàng khác!' : null,
      dateOfBirthAndStartDateError,
    ];
    const firstInfoError = infoErrors.find(Boolean);
    if (firstInfoError) {
      setFormError(firstInfoError);
      setActiveTab('info');
      return;
    }

    const salaryErrors: Array<string | null> = [
      baseSalaryError,
      insuranceBaseSalaryError,
      otWeekdayError,
      otSundayError,
      allowancesError,
    ];
    const firstSalaryError = salaryErrors.find(Boolean);
    if (firstSalaryError) {
      setFormError(firstSalaryError);
      setActiveTab('salary');
      return;
    }

    const effectiveBankName = bankSelect === 'OTHER' ? customBankName.trim() : bankSelect;

    const targetBranchId = workingBranchId || (branches[0] ? branches[0].id : '');
    if (!targetBranchId) {
      setFormError('Vui lòng chọn chi nhánh làm việc!');
      return;
    }

    const effectiveAvatar = avatarUrl || (faceImageUrls.length > 0 ? faceImageUrls[0] : undefined);
    const effectiveFaceDesc =
      faceDescriptorsList.length > 0 ? JSON.stringify(faceDescriptorsList) : faceDescriptor;
    const effectiveFaceUrls =
      faceImageUrls.length > 0
        ? JSON.stringify(faceImageUrls)
        : effectiveAvatar
          ? JSON.stringify([effectiveAvatar])
          : undefined;

    const normalizedPhone = phone
      .trim()
      .replace(/[\s.\-]/g, '')
      .replace(/^\+84/, '0')
      .replace(/^84(?=[0-9]{9}$)/, '0');
    const normalizedCitizenId = citizenId.trim().replace(/\s+/g, '');

    const payload = mapFormToCreatePayload(
      {
        employeeCode: !employee ? employeeCode : undefined,
        fullName: fullName.replace(/\s+/g, ' ').trim(),
        citizenId: normalizedCitizenId,
        phone: normalizedPhone,
        email,
        address,
        startDate,
        note,
        gender,
        dateOfBirth,
        bankAccountNumber,
        bankName: effectiveBankName,
        bankAccountHolder,
        avatarUrl: effectiveAvatar,
        faceDescriptor: effectiveFaceDesc,
        faceImageUrls: effectiveFaceUrls,
        salaryBranchId: targetBranchId,
        userId: userId && !userId.startsWith('temp_') ? userId : undefined,
        userName: userName.trim() || undefined,
        password: userPassword.trim() || undefined,
        role: 'STAFF',
      },
      {
        salaryType,
        baseSalary: Number(baseSalary) || 0,
        hasLaborContract: salaryType === 'monthly' && hasLaborContract,
        insuranceBaseSalary:
          salaryType === 'monthly' && hasLaborContract
            ? insuranceBaseSalary === ''
              ? Number(baseSalary) || 0
              : Number(insuranceBaseSalary)
            : undefined,
        otWeekday: otWeekday || '150%',
        otSunday: otSunday || '200%',
        otDayOff: otDayOff || '200%',
        otHoliday,
        allowances: enableAllowance ? allowances : [],
      },
      targetBranchId
    );

    setIsSubmitting(true);
    try {
      let savedEmp: Employee;
      let accountWarning: string | undefined;
      if (employee?.id) {
        savedEmp = await employeeApi.updateEmployee(employee.id, payload);
      } else {
        savedEmp = await employeeApi.createEmployee(payload);
        if (savedEmp.id && userName && !savedEmp.userName) {
          try {
            const accRes = await employeeApi.createIdentityAccount(savedEmp.id, {
              username: userName.trim(),
              password: userPassword.trim() || 'Staff@123456',
              role: 'STAFF',
              displayName: fullName,
            });
            savedEmp = {
              ...savedEmp,
              userId: accRes.userId,
              userName: accRes.username || userName,
            };
          } catch (accountErr: any) {
            console.error('Lỗi khi tự động cấp tài khoản cho nhân viên mới:', accountErr);
            accountWarning =
              accountErr?.response?.data?.message ||
              accountErr?.message ||
              'Không thể tự động cấp tài khoản đăng nhập.';
          }
        }
      }

      onSave(savedEmp, isAddNew, accountWarning);
      if (!isAddNew) {
        onClose();
      } else {
        setFullName('');
        setEmployeeCode('');
        setPhone('');
        setEmail('');
        setCitizenId('');
        setDateOfBirth('');
        setAvatarUrl('');
        setFaceDescriptor(null);
        setFaceImageUrls([]);
        setFaceDescriptorsList([]);
        setFaceScanStatus('idle');
        setFaceScanMessage(null);
        setUserId('');
        setUserName('');
        setUserPassword('');
        setFormError(null);
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Lưu thông tin thất bại. Vui lòng kiểm tra lại.';
      setFormError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    activeTab,
    setActiveTab,
    showCreateUser,
    setShowCreateUser,
    showCreateAllowance,
    setShowCreateAllowance,
    isSubmitting,
    formError,
    fullName,
    setFullName,
    employeeCode,
    setEmployeeCode,
    phone,
    setPhone,
    email,
    setEmail,
    avatarUrl,
    setAvatarUrl,
    faceImageUrls,
    faceScanStatus,
    faceScanMessage,
    isUploadingAvatar,
    avatarInputRef,
    trainingInputRef,
    gender,
    setGender,
    dateOfBirth,
    setDateOfBirth,
    citizenId,
    setCitizenId,
    address,
    setAddress,
    startDate,
    setStartDate,
    workingBranchId,
    userId,
    userName,
    note,
    setNote,
    bankAccountNumber,
    setBankAccountNumber,
    bankSelect,
    setBankSelect,
    customBankName,
    setCustomBankName,
    bankAccountHolder,
    setBankAccountHolder,
    salaryType,
    setSalaryType,
    baseSalary,
    setBaseSalary,
    hasLaborContract,
    setHasLaborContract,
    insuranceBaseSalary,
    setInsuranceBaseSalary,
    otWeekday,
    setOtWeekday,
    otSunday,
    setOtSunday,
    setOtDayOff,
    enableAllowance,
    setEnableAllowance,
    allowances,
    touched,
    hasSubmitted,
    markTouched,
    fullNameError,
    phoneError,
    duplicateNameWarning,
    dateOfBirthAndStartDateError,
    allowancesError,
    citizenIdError,
    employeeCodeError,
    emailError,
    baseSalaryError,
    insuranceBaseSalaryError,
    otWeekdayError,
    otSundayError,
    noteError,
    addressError,
    bankAccountNumberError,
    bankAccountHolderError,
    isBranchDropdownOpen,
    setIsBranchDropdownOpen,
    branchSearchKeyword,
    setBranchSearchKeyword,
    branchDropdownRef,
    filteredBranches,
    handleSelectBranch,
    handleAvatarUpload,
    handleTrainingImageUpload,
    handleRemoveTrainingImage,
    handleRemoveAvatar,
    handleAllowanceNameChange,
    handleAllowanceAmountChange,
    handleAllowanceToggle,
    handleDeleteAllowance,
    handleAddAllowanceRow,
    totalAllowances,
    handleAddAllowanceSuccess,
    handleCreateUserSuccess,
    handleSave,
  };
}

export type EmployeeFormState = ReturnType<typeof useEmployeeForm>;

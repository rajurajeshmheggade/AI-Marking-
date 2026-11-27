import React from 'react';
import {
  Search,
  ChevronDown,
  Trash2,
  Plus,
  Eye,
  EyeOff,
  X,
  Save,
  ShieldCheck,
  UserCog,
  Edit2,
  Check,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import axios from 'axios';
import { PageLoader } from "@/components/ui/loader";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import { API_BASE1, CONFIG_PRIVILEGES, USER_STATUS, PAST_DATE_MESSAGE } from '../../constants';
import { toDateInputValue, formatDateDDMMYYYY, getTodayISO } from '../../utils/dates';
import { resolveUserStatus } from '../../utils/userStatus';
import type { CustomerOption, Organization } from '../../types';
import { CUST_CODE } from "@/lib/customer";

/** The customers offered in the Customer dropdowns (there is no customer-details API). */
const CUSTOMER_LIST: CustomerOption[] = [{ customercode: CUST_CODE, customername: CUST_CODE }];

const RoleManagementSection = () => {
  const loggedInRole = typeof window !== 'undefined' ? (sessionStorage.getItem('userRole') || 'superadmin').toLowerCase() : 'superadmin';
  const loggedInCustomer = typeof window !== 'undefined' ? sessionStorage.getItem('customerCode') || CUST_CODE : CUST_CODE;
  const loggedInOrg = typeof window !== 'undefined' ? sessionStorage.getItem('orgCode') || '' : '';
  const isAdmin = loggedInRole === 'admin';

  const [selectedCustomer, setSelectedCustomer] = React.useState(isAdmin ? loggedInCustomer : CUST_CODE);
  const customerList = CUSTOMER_LIST;
  const [organizations, setOrganizations] = React.useState<Organization[]>([]);
  const [selectedOrg, setSelectedOrg] = React.useState(isAdmin ? loggedInOrg : '');
  const [loadingOrgs, setLoadingOrgs] = React.useState(true);

  const [roleList, setRoleList] = React.useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  const [showModal, setShowModal] = React.useState(false);
  const [editItem, setEditItem] = React.useState<any>(null);

  // Action Modals State
  const [actionConfirm, setActionConfirm] = React.useState<{type: 'Approve' | 'Reject' | 'Delete' | null, id: string | null}>({ type: null, id: null });

  // Form state for Edit/Create
  const [formFirstName, setFormFirstName] = React.useState('');
  const [formLastName, setFormLastName] = React.useState('');
  const [formEmail, setFormEmail] = React.useState('');
  const [formContactNumber, setFormContactNumber] = React.useState('');
  const [formAddress, setFormAddress] = React.useState('');
  
  const [formUsername, setFormUsername] = React.useState('');
  const [formPassword, setFormPassword] = React.useState('');
  // Show/hide toggle for the password field. The Edit and Create modals are
  // never open at once and share formPassword, so one flag covers both.
  const [showFormPassword, setShowFormPassword] = React.useState(false);
  const [formFromDate, setFormFromDate] = React.useState('');
  const [formToDate, setFormToDate] = React.useState('');
  const [formStatus, setFormStatus] = React.useState('Active');
  // The values the edit dialog opened with. Save Changes stays disabled until one
  // of the fields differs from this snapshot.
  const [editSnapshot, setEditSnapshot] = React.useState<Record<string, string> | null>(null);
  const [formCustomer, setFormCustomer] = React.useState('');
  const [formOrg, setFormOrg] = React.useState('');
  const [showCreateModal, setShowCreateModal] = React.useState(false);

  // Advanced Add User Modal State
  const [showAdvancedAddUser, setShowAdvancedAddUser] = React.useState(false);
  const [advUsername, setAdvUsername] = React.useState('');
  const [advPassword, setAdvPassword] = React.useState('');
  const [advFromDate, setAdvFromDate] = React.useState('');
  const [advToDate, setAdvToDate] = React.useState('');
  const [advStatus, setAdvStatus] = React.useState('Active');

  // Filter state
  const [filterStatus, setFilterStatus] = React.useState('');
  const [searchQuery, setSearchQuery] = React.useState('');

  React.useEffect(() => {
    const fetchOrgs = async () => {
      setLoadingOrgs(true);
      try {
        const res = await fetch(`${API_BASE1}/organization-details?CustCode=${selectedCustomer || CUST_CODE}`);
        const data = await res.json();
        const orgData = data.data || data || [];
        setOrganizations(orgData);
        if (orgData.length > 0) {
          setSelectedOrg(String(orgData[0].organizationid));
        }
      } catch { setOrganizations([]); } finally { setLoadingOrgs(false); }
    };
    fetchOrgs();
  }, [selectedCustomer]);

  const fetchUsers = React.useCallback(async () => {
    if (!selectedCustomer || !selectedOrg) return;
    setLoadingUsers(true);
    try {
      const userCode = sessionStorage.getItem('username') || sessionStorage.getItem('userCode') || 'superadmin';
      // Resolve org name from the organizations list; fall back to selectedOrg if not found
      const orgName = organizations.find(o => String(o.organizationid) === String(selectedOrg))?.organizationname || selectedOrg;
      const url = `${API_BASE1}/get-user-details?UserCode=${userCode}&OrgCode=${encodeURIComponent(orgName)}&CustCode=${selectedCustomer}`;
      const res = await fetch(url);
      const data = await res.json();
      
      if (data && data.userDetails) {
        // Map API payload to internal structure and filter out admins
        const mappedUsers = data.userDetails
          .filter((u: any) => (u.userrole || '').toLowerCase() !== 'admin')
          .map((u: any, idx: number) => ({
            id: u.usercode, // use usercode as id
            userid: u.userid || u.userId || u.user_id || 0, // numeric primary key for edit payload
            customer: u.customercode,
            orgId: u.organizationcode,
            orgName: u.organizationname,
            username: (u.username || '').trim(),
            usercode: u.usercode,
            fromDate: u.fromdate,
            toDate: u.todate,
            status: resolveUserStatus(u.fromdate, u.todate, u.active ?? u.activestatus),
            active: u.active ?? u.activestatus,
            role: (u.userrole || '').toLowerCase(),
            // Profile fields for pre-filling the Edit modal
            firstName: u.firstname || u.firstName || '',
            lastName: u.lastname || u.lastName || '',
            // The API names these gmail / contact_number / password_hash; the other
            // spellings are kept so older payloads keep working.
            email: u.gmail || u.email || u.emailid || '',
            contactNumber: u.contact_number || u.contactnumber || u.contactNumber || u.contact || u.phone || '',
            password: u.password_hash || u.passwordHash || u.password || '',
            address: u.address || ''
          }));
        setRoleList(mappedUsers);
      } else {
        setRoleList([]);
      }
    } catch (err) {
      console.error('Failed to fetch users', err);
      setRoleList([]);
    } finally {
      setLoadingUsers(false);
    }
  }, [selectedCustomer, selectedOrg, organizations, API_BASE1]);

  React.useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const saveList = (list) => {
    setRoleList(list);
  };

  const currentOrgName = organizations.find(o => String(o.organizationid) === selectedOrg)?.organizationname || selectedOrg;

  const filteredRoles = roleList.filter(r => {
    const matchCustomer = (r.customer || '').trim() === (selectedCustomer || '').trim();
    const matchOrg = (selectedOrg === '' || r.orgId === selectedOrg || r.orgId === currentOrgName || r.orgId === sessionStorage.getItem('orgCode') || r.orgId === '');
    const matchRole = !(isAdmin && r.role === 'admin');
    
    const matchStatus = filterStatus ? r.status === filterStatus : true;
    
    const searchStr = searchQuery.toLowerCase();
    const matchSearch = !searchQuery || 
      (r.username || '').toLowerCase().includes(searchStr) || 
      (r.usercode || '').toLowerCase().includes(searchStr);

    return matchCustomer && matchOrg && matchRole && matchStatus && matchSearch;
  });

  // True once any field in the edit dialog differs from the values it opened with.
  const hasEditChanges = React.useMemo(() => {
    if (!editSnapshot) return false;
    const current: Record<string, string> = {
      username: formUsername,
      password: formPassword,
      firstName: formFirstName,
      lastName: formLastName,
      email: formEmail,
      contactNumber: formContactNumber,
      address: formAddress,
      fromDate: formFromDate,
      toDate: formToDate,
      status: String(formStatus ?? ''),
    };
    return Object.keys(current).some(key => (current[key] ?? '') !== (editSnapshot[key] ?? ''));
  }, [editSnapshot, formUsername, formPassword, formFirstName, formLastName, formEmail,
    formContactNumber, formAddress, formFromDate, formToDate, formStatus]);

  const openEdit = (item: any) => {
    setEditItem(item);
    setFormUsername(item.usercode || item.username || '');
    setFormPassword(item.password || '');
    
    // Parse First/Last name from username if explicit fields are missing
    let fName = item.firstName || item.firstname || '';
    let lName = item.lastName || item.lastname || '';
    const fullName = (item.username || '').trim();
    if (!fName && fullName) {
      const parts = fullName.split(' ');
      fName = parts[0] || '';
      lName = parts.slice(1).join(' ') || '';
    }
    
    setFormFirstName(fName);
    setFormLastName(lName);
    setFormEmail(item.email || '');
    setFormContactNumber(item.contactNumber || item.contactnumber || item.contact || '');
    setFormAddress(item.address || '');
    // Read as local calendar dates: toISOString() reports UTC, which pre-fills the
    // previous day for anyone west of UTC.
    setFormFromDate(toDateInputValue(item.fromDate));
    setFormToDate(toDateInputValue(item.toDate));
    setFormStatus(item.status);
    setShowFormPassword(false); // always reopen masked
    setEditSnapshot({
      username: item.usercode || item.username || '',
      password: item.password || '',
      firstName: fName,
      lastName: lName,
      email: item.email || '',
      contactNumber: item.contactNumber || item.contactnumber || item.contact || '',
      address: item.address || '',
      fromDate: toDateInputValue(item.fromDate),
      toDate: toDateInputValue(item.toDate),
      status: String(item.status ?? ''),
    });
    setShowModal(true);
  };

  const openCreate = () => {
    setEditItem(null);
    setEditSnapshot(null);
    setFormUsername('');
    setFormPassword('');
    setFormCustomer('');
    setFormOrg(selectedOrg);
    setFormFromDate('');
    setFormToDate('');
    setFormFirstName('');
    setFormLastName('');
    setFormEmail('');
    setFormContactNumber('');
    setFormAddress('');
    setShowFormPassword(false); // always reopen masked
    setShowCreateModal(true);
  };

  const handleEditSave = async () => {
    // Validate required fields. Same required set as the Create dialog, so the
    // two forms ask for exactly the same data.
    if (!formFirstName.trim() || !formEmail.trim() || !formPassword.trim() || !formFromDate || !formToDate) {
      toast.error('Fill in all required fields.');
      return;
    }
    
    if (new Date(formToDate) < new Date(formFromDate)) {
      toast.error('The Active To date cannot be earlier than the Active From date.');
      return;
    }
    
    if (formFirstName.trim() && (!/^[A-Za-z\s]+$/.test(formFirstName.trim()) || formFirstName.trim().length > 60)) {
      toast.error('First Name can contain only letters and spaces (maximum 60 characters).');
      return;
    }
    if (formFirstName.trim() && formFirstName.trim().length < 3) {
      toast.error('First Name must contain at least 3 characters.');
      return;
    }
    if (formLastName.trim() && (!/^[A-Za-z\s]+$/.test(formLastName.trim()) || formLastName.trim().length > 100)) {
      toast.error('Last Name can contain only letters and spaces (maximum 100 characters).');
      return;
    }
    if (formLastName.trim() && formLastName.trim().length < 1) {
      toast.error('Last Name must contain at least 1 character.');
      return;
    }
    if (formAddress.trim().length > 100) {
      toast.error('Address cannot exceed 100 characters.');
      return;
    }
    if (formEmail.trim()) {
      const emailRegex = /^([A-Za-z0-9._%+-]{1,64})@(([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63})$/;
      if (!emailRegex.test(formEmail.trim())) {
        toast.error('Enter a valid email address.');
        return;
      }
    }
    if (formContactNumber.trim() && !/^\+?\d{8,20}$/.test(formContactNumber.trim())) {
      toast.error('Contact Number must be 8–20 digits, optionally starting with +.');
      return;
    }
    // Password is optional on edit — only validate if provided
    if (formPassword.trim()) {
      const pwdOk = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{6,60}$/.test(formPassword);
      if (!pwdOk) {
        toast.error('Password must be 6–60 characters and include an uppercase letter, a lowercase letter, a number and a special character.');
        return;
      }
    }
    setIsSaving(true);
    try {
      const selectedOrgName = organizations.find(o => String(o.organizationid) === String(formOrg || selectedOrg))?.organizationname || (formOrg || selectedOrg);
      const payload = {
        userId: Number(editItem?.userid || editItem?.userId || 0),
        organizationId: selectedOrgName,
        customerCode: formCustomer || selectedCustomer,
        firstName: formFirstName,
        lastName: formLastName,
        email: formEmail,
        contactNumber: formContactNumber,
        address: formAddress,
        loginName: formUsername,
        passwordHash: formPassword || undefined,
        userRole: 'User',
        userCode: formUsername,
        isSSO: 0,
        fromDate: formFromDate ? `${formFromDate}` : new Date().toISOString().split('Z')[0],
        toDate: formToDate ? `${formToDate}` : new Date(new Date().setFullYear(new Date().getFullYear() + 10)).toISOString().split('Z')[0]
      };
      const res = await fetch(`${API_BASE1}/create-user`, {
        method: 'POST',
        headers: { 'accept': '*/*', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const resData = await res.json().catch(() => null);
      // E001 = login name already exists
      if (resData?.status === 'E001' || resData?.errorCode === 'E001' || resData?.errorcode === 'E001') {
        toast.error('This login name already exists. Please choose a different one.');
        return;
      }
      if (res.ok) {
        toast.success('User updated');
        setShowModal(false);
        fetchUsers();
      } else {
        toast.error(resData?.message || resData?.Message || 'Unable to update the user. Please try again.');
      }
    } catch (err) {
      console.error(err);
      toast.error('Unable to update the user. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreate = async () => {
    if (!formFirstName.trim() || !formEmail.trim() || !formUsername.trim() || !formPassword.trim() || !formFromDate || !formToDate) {
      toast.error('Fill in all required fields.');
      return;
    }

    if (new Date(formToDate) < new Date(formFromDate)) {
      toast.error('The Active To date cannot be earlier than the Active From date.');
      return;
    }

    if (!/^[A-Za-z\s]+$/.test(formFirstName.trim()) || formFirstName.trim().length > 60) {
      toast.error('First Name can contain only letters and spaces (maximum 60 characters).');
      return;
    }

    if (formFirstName.trim().length < 3) {
      toast.error('First Name must contain at least 3 characters.');
      return;
    }

    if (formLastName.trim() && (!/^[A-Za-z\s]+$/.test(formLastName.trim()) || formLastName.trim().length > 100)) {
      toast.error('Last Name can contain only letters and spaces (maximum 100 characters).');
      return;
    }

    // Last Name takes a single character; only the letters/spaces and 100-char
    // rules above apply to it. First Name keeps its minimum of three.
    if (formLastName.trim() && formLastName.trim().length < 1) {
      toast.error('Last Name must contain at least 1 character.');
      return;
    }

    if (formAddress.trim().length > 100) {
      toast.error('Address cannot exceed 100 characters.');
      return;
    }

    const emailRegex = /^([A-Za-z0-9._%+-]{1,64})@(([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63})$/;
    if (!emailRegex.test(formEmail.trim())) {
      toast.error('Enter a valid email address.');
      return;
    }

    if (formContactNumber.trim() && !/^\+?\d{10,13}$/.test(formContactNumber.trim())) {
      toast.error('Contact Number must be 10–13 digits, optionally starting with +.');
      return;
    }

    if (!/^[A-Za-z0-9]+$/.test(formUsername.trim()) || formUsername.trim().length < 4 || formUsername.trim().length > 20) {
      toast.error('Login Name must be 4–20 letters or numbers.');
      return;
    }

    const pwdOk = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{6,60}$/.test(formPassword);
    if (!pwdOk) {
      toast.error('Password must be 6–60 characters and include an uppercase letter, a lowercase letter, a number and a special character.');
      return;
    }
    setIsSaving(true);
    try {
      // Resolve org name from selected org id
      const selectedOrgName = organizations.find(o => String(o.organizationid) === String(formOrg || selectedOrg))?.organizationname || (formOrg || selectedOrg);
      const payload = {
        userId: 0,
        organizationId: selectedOrgName,
        customerCode: formCustomer || selectedCustomer,
        firstName: formFirstName,
        lastName: formLastName,
        email: formEmail,
        contactNumber: formContactNumber,
        address: formAddress,
        loginName: formUsername,
        passwordHash: formPassword || 'defaultPass123',
        userRole: 'User',
        userCode: formUsername,
        isSSO: 0,
        fromDate: formFromDate ? `${formFromDate}` : new Date().toISOString().split('Z')[0],
        toDate: formToDate ? `${formToDate}` : new Date(new Date().setFullYear(new Date().getFullYear() + 10)).toISOString().split('Z')[0]
      };

      const res = await fetch(`${API_BASE1}/create-user`, {
        method: 'POST',
        headers: {
          'accept': '*/*',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      const resData = await res.json().catch(() => null);
      // E001 = login name already exists
      if (resData?.status === 'E001' || resData?.errorCode === 'E001' || resData?.errorcode === 'E001') {
        toast.error('This login name already exists. Please choose a different one.');
        return;
      }
      if (res.ok) {
        toast.success('User created');
        setShowCreateModal(false);
        setShowModal(false);
        fetchUsers();
      } else {
        toast.error(resData?.message || resData?.Message || 'Unable to create the user. Please try again.');
      }
    } catch (err) {
      console.error(err);
      toast.error('Unable to create the user. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleActionConfirm = async () => {
    const { type, id } = actionConfirm;
    if (!id || !type) return;

    if (type === 'Delete') {
      const target = roleList.find(r => r.id === id);
      if (!target) {
        setActionConfirm({ type: null, id: null });
        return;
      }
      setIsSaving(true);
      try {
        const payload = {
          custCode: target.customer || selectedCustomer,
          orgCode: target.orgId || selectedOrg,
          // usercode from get-user-details is the login name; username is the
          // display name (firstname + lastname) and is only a last resort.
          loginName: (target.usercode || '').trim() || (target.username || '').trim() || target.id,
        };
        const res = await axios.post(`${API_BASE1}/delete-user`, payload);
        const data = (res && res.data) || {};
        const statusCode = data.statusCode ?? data.status;
        // S001 is the only success. On F001 - or anything unrecognised - the row
        // stays put, so the table never claims a delete the backend refused.
        if (statusCode === 'S001') {
          saveList(roleList.filter(r => r.id !== id));
          toast.success(data.message || 'User deleted');
        } else {
          toast.error(data.message || 'Unable to delete the user. Please try again.');
        }
      } catch (e) {
        console.error('Delete user failed', e);
        toast.error('Unable to delete the user. Please try again.');
      } finally {
        setIsSaving(false);
        setActionConfirm({ type: null, id: null });
      }
      return;
    }

    if (type === 'Approve') {
      saveList(roleList.map(r => r.id === id ? { ...r, status: 'Approved' } : r));
      toast.success('User approved');
    } else if (type === 'Reject') {
      saveList(roleList.map(r => r.id === id ? { ...r, status: 'Rejected' } : r));
      toast.success('User rejected');
    }
    setActionConfirm({ type: null, id: null });
  };

  const configLabel = (ids) => { if (!ids) return 'None'; if (Array.isArray(ids)) { if (ids.includes('all')) return 'All (Full Access)'; return ids.map(id => CONFIG_PRIVILEGES.find(c => c.id === id)?.label || id).join(', ') || 'None'; } return CONFIG_PRIVILEGES.find(c => c.id === ids)?.label || ids; };

  return (
    <div className="relative flex-1 flex flex-col min-h-0 bg-slate-50/50">
      {isSaving && <PageLoader />}

      {/* Content: Table */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="w-full">
          {/* Customer & Org Dropdowns + Filters Bar */}
          <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-4">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4 flex-wrap">
              {/* Customer Dropdown */}
              {!isAdmin && (
                <>
                  <div className="w-52">
                    <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Select Customer</label>
                    <div className="relative group">
                      <select
                        value={selectedCustomer}
                        onChange={e => setSelectedCustomer(e.target.value)}
                        className="w-full px-4 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white shadow-sm hover:border-blue-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all appearance-none cursor-pointer text-gray-700 font-medium"
                      >
                        {customerList.length > 0 ? customerList.map(c => (
                          <option key={c.customercode || c.id} value={c.customercode || c.id}>
                            {c.customername || c.name || c.customercode}
                          </option>
                        )) : <option value={CUST_CODE}>{CUST_CODE}</option>}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none group-hover:text-blue-500 transition-colors" />
                    </div>
                  </div>
                  <div className="w-64">
                    <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Select Organization</label>
                    <div className="relative group">
                      <select
                        value={selectedOrg}
                        onChange={e => setSelectedOrg(e.target.value)}
                        className="w-full px-4 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white shadow-sm hover:border-blue-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all appearance-none cursor-pointer text-gray-700 font-medium"
                      >
                        {organizations.map(org => (
                          <option key={org.organizationid} value={org.organizationid}>
                            {org.organizationname}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none group-hover:text-blue-500 transition-colors" />
                    </div>
                  </div>
                </>
              )}

              {/* Spacer */}
              <div className="flex-1" />

              {/* Action Buttons & Filters */}
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  onClick={() => { openCreate(); }}
                  className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#2563eb] to-blue-500 text-white hover:from-blue-600 hover:to-blue-700 shadow-sm rounded-lg text-sm font-bold transition-all"
                >
                  <Plus className="w-4 h-4" /> Add User
                </button>
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]"
                >
                  <option value="">All Statuses</option>
                  <option value={USER_STATUS.yetToBeActive}>{USER_STATUS.yetToBeActive}</option>
                  <option value={USER_STATUS.active}>{USER_STATUS.active}</option>
                  <option value={USER_STATUS.inactive}>{USER_STATUS.inactive}</option>
                </select>
                <div className="flex items-center gap-2 relative">
                  <Search className="w-4 h-4 absolute left-3 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search users..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="pl-9 pr-3 py-2 text-sm w-48 border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]"
                  />
                </div>
              </div>
            </div>

            {/* Summary Info */}
            {selectedOrg && (
              <div className="mt-3 pt-3 border-t border-gray-100 flex items-center gap-3">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563eb] to-purple-600 flex items-center justify-center shadow-sm">
                  <ShieldCheck className="w-3.5 h-3.5 text-white" />
                </div>
                <p className="text-xs text-gray-500">
                  Total Users: <span className="font-semibold text-blue-600">{filteredRoles.length}</span>
                </p>
              </div>
            )}
          </div>

          {/* Tables */}
          {(() => {
            const renderTable = (data, title, type) => (
              <div className="mb-8 last:mb-0">
                {title && <h3 className="text-sm font-bold text-gray-800 mb-3 ml-1">{title}</h3>}
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px]">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="text-left text-xs font-bold text-gray-500 uppercase tracking-wider px-5 py-3">Username</th>
                          {type === 'admin' && <th className="text-left text-xs font-bold text-gray-500 uppercase tracking-wider px-5 py-3">Configuration</th>}
                          <th className="text-left text-xs font-bold text-gray-500 uppercase tracking-wider px-5 py-3">Active From</th>
                          <th className="text-left text-xs font-bold text-gray-500 uppercase tracking-wider px-5 py-3">Active To</th>
                          <th className="text-left text-xs font-bold text-gray-500 uppercase tracking-wider px-5 py-3">Status</th>
                          <th className="text-left text-xs font-bold text-gray-500 uppercase tracking-wider px-5 py-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.length === 0 ? (
                          <tr>
                            <td colSpan={type === 'admin' ? 5 : 5} className="py-16 text-center">
                              <div className="flex flex-col items-center gap-3">
                                <div className="w-14 h-14 rounded-2xl bg-gray-100 flex items-center justify-center">
                                  <ShieldCheck className="w-7 h-7 text-gray-300" />
                                </div>
                                <p className="text-sm font-semibold text-gray-500">No {title ? title.toLowerCase() : 'users'} found</p>
                              </div>
                            </td>
                          </tr>
                        ) : data.map((item, idx) => {
                          return (
                            <tr key={item.id} className={"border-b border-gray-50 hover:bg-blue-50/30 transition-colors " + (idx % 2 === 0 ? '' : 'bg-gray-50/30')}>
                              <td className="px-5 py-3.5">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-sm bg-gradient-to-br from-blue-500 to-indigo-600">
                                    {(item.username || 'U').charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <span className="text-sm font-semibold text-gray-800 block">{item.username}</span>

                                  </div>
                                </div>
                              </td>
                              {type === 'admin' && (
                                <td className="px-5 py-3.5">
                                  <span className="text-xs text-gray-600 bg-gray-50 px-2 py-1 rounded border border-gray-200 block truncate max-w-[150px]" title={configLabel(item.configPrivilege)}>
                                    {configLabel(item.configPrivilege)}
                                  </span>
                                </td>
                              )}
                              <td className="px-5 py-3.5 text-sm text-gray-600">
                                {formatDateDDMMYYYY(item.fromDate)}
                              </td>
                              <td className="px-5 py-3.5 text-sm text-gray-600">
                                {formatDateDDMMYYYY(item.toDate)}
                              </td>
                              <td className="px-5 py-3.5">
                                <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${
                                  item.status === 'Active' ? 'bg-teal-50 text-teal-600 border-teal-200' :
                                  'bg-gray-100 text-gray-500 border-gray-300'
                                }`}>
                                  {item.status || 'Unknown'}
                                </span>
                              </td>
                              <td className="px-5 py-3.5">
                                <div className="flex items-center gap-2">
                                  {/* Edit stays available whatever the status. */}
                                  <button onClick={() => openEdit(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors border text-[#2563eb] bg-blue-50 border-blue-100 hover:bg-blue-100">
                                    <Edit2 className="w-3 h-3" /> Edit
                                  </button>
                                  {/* Delete stays available for both active and inactive users. */}
                                  <button onClick={() => setActionConfirm({ type: 'Delete', id: item.id })}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors border text-red-500 bg-red-50 border-red-100 hover:bg-red-100">
                                    <Trash2 className="w-3 h-3" /> Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );

            // Always render only the Users table (no separate Administrators table)
            return renderTable(filteredRoles, '', 'user');
          })()}
        </div>
      </div>

      {/* Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl ring-1 ring-black/5 flex flex-col overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-2 duration-200">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#2563eb] to-purple-600 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
                  <UserCog className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Edit User</h3>
                  <p className="text-xs text-white/70">Update the user details and access period.</p>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                title="Close"
                className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/20 text-white hover:bg-white/40 transition-colors flex-shrink-0 focus:outline-none focus:ring-2 focus:ring-white/50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto max-h-[65vh] bg-gray-50/40">
              <p className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">
                <span className="w-1 h-3.5 rounded-full bg-gradient-to-b from-[#2563eb] to-purple-600" />
                Personal Details
              </p>

              {/* Populated by openEdit from the get-user-details response; a field the
                  API returns as null simply shows empty rather than being omitted. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 p-4 bg-white rounded-xl border border-gray-100 shadow-sm">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">First Name <span className="text-red-400">*</span></label>
                  <input value={formFirstName} onChange={e => setFormFirstName(e.target.value)} placeholder="First name"
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white transition-all hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/20" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Last Name</label>
                  <input value={formLastName} onChange={e => setFormLastName(e.target.value)} placeholder="Last name" maxLength={100}
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white transition-all hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/20" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Email <span className="text-red-400">*</span></label>
                  <input type="email" value={formEmail} onChange={e => setFormEmail(e.target.value)} placeholder="name@example.com"
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white transition-all hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/20" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Contact Number</label>
                  <input value={formContactNumber} onChange={e => setFormContactNumber(e.target.value)} placeholder="e.g. +441234567890"
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white transition-all hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/20" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Address</label>
                  <input value={formAddress} onChange={e => setFormAddress(e.target.value)} placeholder="Address" maxLength={100}
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white transition-all hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/20" />
                </div>
              </div>

              <p className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">
                <span className="w-1 h-3.5 rounded-full bg-gradient-to-b from-[#2563eb] to-purple-600" />
                Account Details
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 p-4 bg-white rounded-xl border border-gray-100 shadow-sm">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Login Name <span className="text-red-400">*</span></label>
                  <input value={formUsername} disabled
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-gray-100 text-gray-500 cursor-not-allowed focus:outline-none" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Password <span className="text-red-400">*</span></label>
                  {/* Toggling only swaps the input type, so the value is untouched. */}
                  <div className="relative">
                    <input type={showFormPassword ? 'text' : 'password'} value={formPassword} onChange={e => setFormPassword(e.target.value)} placeholder="******"
                      className="w-full px-4 py-2.5 pr-11 text-sm border border-gray-200 rounded-lg bg-white transition-all hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/20" />
                    <button
                      type="button"
                      onClick={() => setShowFormPassword(v => !v)}
                      title={showFormPassword ? 'Hide password' : 'Show password'}
                      aria-label={showFormPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors focus:outline-none"
                    >
                      {showFormPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[10px] text-gray-400 mt-1.5 leading-snug">6–60 characters, including uppercase, lowercase, a number and a special character</p>
                </div>
              </div>

              <p className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">
                <span className="w-1 h-3.5 rounded-full bg-gradient-to-b from-[#2563eb] to-purple-600" />
                Access Period
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 p-4 bg-white rounded-xl border border-gray-100 shadow-sm">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Active From <span className="text-red-400">*</span></label>
                  {/* min greys out past dates in the picker; the onChange guard also
                      catches a past date typed straight into the field. */}
                  <input type="date" value={formFromDate}
                    min={getTodayISO()}
                    onChange={e => {
                      const value = e.target.value;
                      if (value && value < getTodayISO()) {
                        toast.error(PAST_DATE_MESSAGE);
                        return;
                      }
                      setFormFromDate(value);
                    }}
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white transition-all hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/20 cursor-pointer" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Active To <span className="text-red-400">*</span></label>
                  <input type="date" value={formToDate}
                    min={formFromDate || getTodayISO()}
                    onChange={e => {
                      const value = e.target.value;
                      if (value && value < getTodayISO()) {
                        toast.error(PAST_DATE_MESSAGE);
                        return;
                      }
                      setFormToDate(value);
                    }}
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white transition-all hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-500/20 cursor-pointer" />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-gray-100 flex justify-center sm:justify-end gap-3 bg-white flex-shrink-0">
              <button onClick={() => setShowModal(false)} className="px-6 py-2.5 text-sm border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-50 hover:border-gray-300 font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-gray-300">
                Cancel
              </button>
              {/* Editing an existing user saves only after something actually changes;
                  creating a user is unaffected. */}
              <button onClick={handleEditSave}
                disabled={!!editItem && !hasEditChanges}
                title={!!editItem && !hasEditChanges ? 'Make a change to enable saving' : undefined}
                className="px-6 py-2.5 text-sm bg-gradient-to-r from-[#2563eb] to-purple-600 text-white font-bold rounded-lg shadow-sm hover:shadow-md hover:brightness-110 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:shadow-sm disabled:hover:brightness-100 disabled:active:scale-100 transition-all flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              >
                <Save className="w-4 h-4" /> Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action Confirmation Modal */}
      {actionConfirm.type && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6 flex flex-col items-center text-center">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center mb-4 ${
              actionConfirm.type === 'Approve' ? 'bg-green-100 text-green-600' :
              actionConfirm.type === 'Reject' ? 'bg-red-100 text-red-600' :
              'bg-red-100 text-red-600'
            }`}>
              {actionConfirm.type === 'Approve' ? <Check className="w-7 h-7" /> : <AlertTriangle className="w-7 h-7" />}
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">{actionConfirm.type} User?</h3>
            <p className="text-sm text-gray-500 mb-6">Are you sure you want to {actionConfirm.type.toLowerCase()} this user? This action cannot be undone.</p>
            <div className="flex w-full gap-3">
              <button onClick={() => setActionConfirm({ type: null, id: null })}
                className="flex-1 py-2.5 text-sm border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 font-semibold transition-colors">
                Cancel
              </button>
              <button onClick={handleActionConfirm}
                className={`flex-1 py-2.5 text-sm rounded-xl font-bold text-white transition-all ${
                  actionConfirm.type === 'Approve' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'
                }`}>
                {actionConfirm.type}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create User/Role Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[90vh] max-w-2xl">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#2563eb] to-purple-600 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
                  <ShieldCheck className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Create User</h3>
                  
                </div>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                title="Close"
                className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/20 text-white hover:bg-white/40 transition-colors flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 bg-gray-50/30">

              {/* Customer & Organization Selection */}
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">Organization</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 p-4 bg-blue-50/60 rounded-xl border border-blue-100">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">
                    Customer <span className="text-red-400">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={formCustomer || selectedCustomer}
                      onChange={e => setFormCustomer(e.target.value)}
                      className="w-full px-3 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-[#2563eb] appearance-none cursor-pointer text-gray-700 font-medium"
                    >
                      {customerList.length > 0 ? customerList.map(c => (
                        <option key={c.customercode || c.id} value={c.customercode || c.id}>
                          {c.customername || c.name || c.customercode}
                        </option>
                      )) : <option value={selectedCustomer}>{selectedCustomer}</option>}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">
                    Organization <span className="text-red-400">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={formOrg || selectedOrg}
                      onChange={e => setFormOrg(e.target.value)}
                      className="w-full px-3 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-[#2563eb] appearance-none cursor-pointer text-gray-700 font-medium"
                    >
                      {organizations.map(org => (
                        <option key={org.organizationid} value={org.organizationid}>
                          {org.organizationname}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">First Name <span className="text-red-400">*</span></label>
                  <input value={formFirstName} onChange={e => setFormFirstName(e.target.value)} placeholder="First name"
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Last Name</label>
                  <input value={formLastName} onChange={e => setFormLastName(e.target.value)} placeholder="Last name" maxLength={100}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Email <span className="text-red-400">*</span></label>
                  <input type="email" value={formEmail} onChange={e => setFormEmail(e.target.value)} placeholder="name@example.com"
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Contact Number</label>
                  <input value={formContactNumber} onChange={e => setFormContactNumber(e.target.value)} placeholder="e.g. +441234567890"
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
                </div>
              </div>

              <div className="mb-4">
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Address</label>
                <input value={formAddress} onChange={e => setFormAddress(e.target.value)} placeholder="Full address" maxLength={100}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
              </div>

              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-6 mb-4">Account Details</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Login Name <span className="text-red-400">*</span></label>
                  <input value={formUsername} onChange={e => setFormUsername(e.target.value)} placeholder="Login name"
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Password <span className="text-red-400">*</span></label>
                  {/* Toggling only swaps the input type, so the value is untouched. */}
                  <div className="relative">
                    <input type={showFormPassword ? 'text' : 'password'} value={formPassword} onChange={e => setFormPassword(e.target.value)} placeholder="Password"
                      className="w-full px-3 py-2 pr-10 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
                    <button
                      type="button"
                      onClick={() => setShowFormPassword(v => !v)}
                      title={showFormPassword ? 'Hide password' : 'Show password'}
                      aria-label={showFormPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors focus:outline-none"
                    >
                      {showFormPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Active From <span className="text-red-400">*</span></label>
                  <input type="date" value={formFromDate} onChange={e => setFormFromDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Active To <span className="text-red-400">*</span></label>
                  <input type="date" value={formToDate} onChange={e => setFormToDate(e.target.value)}
                    min={formFromDate || new Date().toISOString().split('T')[0]}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb]" />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-4 border-t border-gray-100 flex gap-3 flex-shrink-0">
              <button onClick={() => setShowCreateModal(false)} className="flex-1 py-2.5 text-sm border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 font-semibold transition-colors">
                Cancel
              </button>
              {/* Always clickable; handleCreate rejects invalid input with a message. */}
              <button onClick={handleCreate}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm bg-[#2563eb] text-white rounded-xl hover:bg-[#1d4ed8] font-bold shadow-md transition-all">
                <Save className="w-4 h-4" /> Create User
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Advanced Add User Modal */}
      {showAdvancedAddUser && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
              <h3 className="text-base font-bold text-gray-900">Add User</h3>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => setShowAdvancedAddUser(false)}
                      title="Close"
                      className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-400 transition-colors focus:outline-none"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="left" className="text-xs z-[70] bg-gray-800 text-white border-gray-700">Close</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 overflow-y-auto max-h-[60vh]">
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Username <span className="text-red-400">*</span></label>
                <input value={advUsername} onChange={e => setAdvUsername(e.target.value)} placeholder="Enter username"
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/10 text-gray-700" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Password <span className="text-red-400">*</span></label>
                <input type="password" value={advPassword} onChange={e => setAdvPassword(e.target.value)} placeholder="Enter password"
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/10 text-gray-700" />
              </div>
              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Active From</label>
                  <input type="date" value={advFromDate} onChange={e => setAdvFromDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/10 text-gray-700" />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">Active To</label>
                  <input type="date" value={advToDate} onChange={e => setAdvToDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/10 text-gray-700" />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50/50">
              <button onClick={() => {
                  toast.success('User added');
                  setShowAdvancedAddUser(false);
                }}
                disabled={!advUsername.trim() || !advPassword.trim()}
                className="px-6 py-2.5 text-sm bg-gradient-to-r from-[#2563eb] to-blue-500 text-white font-bold rounded-xl shadow-md hover:from-blue-600 hover:to-blue-700 disabled:opacity-50 transition-all flex items-center gap-2"
              >
                <Save className="w-4 h-4" /> Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Memoized: it takes no props and keeps all of its data in its own state, so
 * dashboard-level updates (sidebar toggle, header year/cycle loading) skip it.
 */
const MemoizedRoleManagementSection = React.memo(RoleManagementSection);
export { MemoizedRoleManagementSection as RoleManagementSection };

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { GrievanceCase, MasterCaseGroup, CaseRelationshipStatus } from '../types';
import {
  subscribeToCases,
  subscribeToMasterCases,
  createMasterCaseGroup,
  linkCasesToMasterCase,
  unlinkCaseFromMasterCase,
  updateMasterCaseDetails,
  dissolveMasterCaseGroup,
  createCase,
  updateCaseRecord,
  deleteCaseRecord,
  exportCasesToExcel,
  filterCasesByRole,
  logAuditAction,
  calculateDueDateFromGrievanceDate,
  calculateSlaCompliance,
  evaluateCaseSla,
  getSyncStatus,
  subscribeToSyncStatus,
  syncOfflineCasesToFirestore,
  SyncStatus,
} from '../services/db';
import { useAuth } from './AuthContext';

interface CaseContextType {
  cases: GrievanceCase[];
  filteredCases: GrievanceCase[];
  selectedCase: GrievanceCase | null;
  setSelectedCase: (c: GrievanceCase | null) => void;
  isDetailModalOpen: boolean;
  setIsDetailModalOpen: (open: boolean) => void;
  isNewCaseModalOpen: boolean;
  setIsNewCaseModalOpen: (open: boolean) => void;
  isImportModalOpen: boolean;
  setIsImportModalOpen: (open: boolean) => void;
  detailActiveTab: 'overview' | 'investigation' | 'root_cause' | 'action_plan' | 'communication' | 'evidence' | 'audit';
  setDetailActiveTab: (tab: 'overview' | 'investigation' | 'root_cause' | 'action_plan' | 'communication' | 'evidence' | 'audit') => void;
  
  // Search & Filters
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  statusFilter: string;
  setStatusFilter: (s: string) => void;
  priorityFilter: string;
  setPriorityFilter: (p: string) => void;
  departmentFilter: string;
  setDepartmentFilter: (d: string) => void;
  categoryFilter: string;
  setCategoryFilter: (c: string) => void;
  resetFilters: () => void;

  // Actions
  handleCreateCase: (data: Omit<GrievanceCase, 'id'>) => Promise<GrievanceCase>;
  handleUpdateCase: (caseId: string, updates: Partial<GrievanceCase>, reason?: string) => Promise<void>;
  handleDeleteCase: (caseId: string, reason?: string) => Promise<void>;
  handleImportCases: (newCases: Partial<GrievanceCase>[]) => Promise<number>;
  handleExport: (format?: 'xlsx' | 'csv') => void;
  openCaseDetail: (c: GrievanceCase, tab?: 'overview' | 'investigation' | 'root_cause' | 'action_plan' | 'communication' | 'evidence' | 'audit') => void;
  syncStatus: {
    hasError: boolean;
    errorMessage: string | null;
    lastAttemptAt: string | null;
    pendingSyncCount: number;
  };
  handleSyncOffline: () => Promise<{ synced: number; errors: string[] }>;
  // Multiple Case Identification & Grouping
  masterCases: MasterCaseGroup[];
  activeMasterCases: MasterCaseGroup[];
  handleCreateMasterCase: (
    params: {
      masterCaseId: string;
      title: string;
      relationshipStatus: CaseRelationshipStatus;
      hrNotes?: string;
      sharedKeywords?: string[];
    },
    casesToLink: GrievanceCase[]
  ) => Promise<MasterCaseGroup>;
  handleLinkCasesToMasterCase: (
    group: MasterCaseGroup,
    casesToAdd: GrievanceCase[],
    relationshipStatus?: CaseRelationshipStatus,
    hrNotes?: string
  ) => Promise<MasterCaseGroup>;
  handleUnlinkCase: (
    group: MasterCaseGroup,
    targetCase: GrievanceCase,
    reason: string
  ) => Promise<MasterCaseGroup>;
  handleUpdateMasterCase: (
    group: MasterCaseGroup,
    updates: {
      title?: string;
      relationshipStatus?: CaseRelationshipStatus;
      hrNotes?: string;
    },
    reason?: string
  ) => Promise<MasterCaseGroup>;
  handleDissolveMasterCase: (
    group: MasterCaseGroup,
    reason: string
  ) => Promise<void>;
  stats: {
    total: number;
    activeCount: number;
    open: number;
    investigation: number;
    actionTaken: number;
    closed: number;
    criticalCount: number;
    slaBreachedCount: number;
    activeBreached: number;
    slaApproachingCount: number;
    complianceRate: number;
    hasCases: boolean;
    onTime?: number;
    overdue?: number;
    pending?: number;
    dataIncomplete?: number;
  };
}

const CaseContext = createContext<CaseContextType | undefined>(undefined);

export const CaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const [cases, setCases] = useState<GrievanceCase[]>([]);
  const [masterCases, setMasterCases] = useState<MasterCaseGroup[]>([]);
  const [selectedCase, setSelectedCase] = useState<GrievanceCase | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);
  const [isNewCaseModalOpen, setIsNewCaseModalOpen] = useState<boolean>(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [detailActiveTab, setDetailActiveTab] = useState<'overview' | 'investigation' | 'root_cause' | 'action_plan' | 'communication' | 'evidence' | 'audit'>('overview');

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Sync Status state from db
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus());

  useEffect(() => {
    const unsubSync = subscribeToSyncStatus((st) => setSyncStatus(st));
    return () => unsubSync();
  }, []);

  const handleSyncOffline = async () => {
    return await syncOfflineCasesToFirestore();
  };

  useEffect(() => {
    const unsubscribe = subscribeToCases((allFetchedCases) => {
      setCases(allFetchedCases);
      // Keep selectedCase synchronized in real-time without loop
      setSelectedCase((prev) => {
        if (!prev) return null;
        const found = allFetchedCases.find((c) => c.id === prev.id);
        return found || prev;
      });
    }, currentUser);

    return () => unsubscribe();
  }, [currentUser?.id]);

  useEffect(() => {
    if (!currentUser) {
      setMasterCases([]);
      return;
    }
    const unsubGroups = subscribeToMasterCases((groups) => {
      setMasterCases(groups);
    });
    return () => unsubGroups();
  }, [currentUser?.id]);

  const activeMasterCases = useMemo(
    () => masterCases.filter((g) => !g.isDissolved),
    [masterCases]
  );

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setPriorityFilter('all');
    setDepartmentFilter('all');
    setCategoryFilter('all');
  };

  // Filtered cases for tables and lists
  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesQuery =
          c.ticketId.toLowerCase().includes(q) ||
          c.employeeName.toLowerCase().includes(q) ||
          (c.anonymousAlias && c.anonymousAlias.toLowerCase().includes(q)) ||
          c.department.toLowerCase().includes(q) ||
          c.complaintCategory.toLowerCase().includes(q) ||
          c.assignedPic.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }

      // Status
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;

      // Priority
      if (priorityFilter !== 'all' && c.priority !== priorityFilter) return false;

      // Department
      if (departmentFilter !== 'all' && c.department !== departmentFilter) return false;

      // Category
      if (categoryFilter !== 'all' && c.complaintCategory !== categoryFilter) return false;

      return true;
    });
  }, [cases, searchQuery, statusFilter, priorityFilter, departmentFilter, categoryFilter]);

  // Derived KPI metrics strictly supporting 4-stage lifecycle: Open -> Investigation -> Action Taken -> Closed
  const stats = useMemo(() => {
    const total = cases.length;
    const open = cases.filter((c) => c.status === 'Open').length;
    const investigation = cases.filter((c) => c.status === 'Investigation').length;
    const actionTaken = cases.filter((c) => c.status === 'Action Taken').length;
    const closed = cases.filter((c) => c.status === 'Closed').length;
    
    // Total Active Cases = all cases not Closed!
    const activeCount = open + investigation + actionTaken;
    
    // Critical cases requiring active emergency escalation
    const criticalCount = cases.filter((c) => c.priority === 'Critical' && c.status !== 'Closed').length;
    
    // SLA tracking: Unified SJI SLA compliance calculation
    const slaSummary = calculateSlaCompliance(cases);
    const activeBreached = cases.filter((c) => c.status !== 'Closed' && evaluateCaseSla(c).isOverdue).length;
    const slaApproachingCount = cases.filter((c) => c.status !== 'Closed' && c.slaStatus === 'Approaching Due').length;
    
    const hasCases = total > 0;

    return {
      total,
      activeCount,
      open,
      investigation,
      actionTaken,
      closed,
      criticalCount,
      slaBreachedCount: slaSummary.overdue,
      activeBreached,
      slaApproachingCount,
      complianceRate: slaSummary.complianceRate,
      onTime: slaSummary.onTime,
      overdue: slaSummary.overdue,
      pending: slaSummary.pending,
      dataIncomplete: slaSummary.dataIncomplete,
      hasCases,
    };
  }, [cases]);

  const handleCreateCase = async (data: Omit<GrievanceCase, 'id'>): Promise<GrievanceCase> => {
    if (!currentUser) throw new Error('Unauthorized');
    const created = await createCase(data, currentUser);
    // Instant real-time UI update without waiting for network or reload
    setCases((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
    return created;
  };

  const handleUpdateCase = async (caseId: string, updates: Partial<GrievanceCase>, reason?: string) => {
    if (!currentUser) throw new Error('Unauthorized');
    await updateCaseRecord(caseId, updates, currentUser, reason);
    const nowStamp = new Date().toISOString().replace('T', ' ').substring(0, 16);
    setCases((prev) =>
      prev.map((c) => (c.id === caseId ? { ...c, ...updates, lastUpdate: nowStamp } : c))
    );
    setSelectedCase((prev) => (prev && prev.id === caseId ? { ...prev, ...updates, lastUpdate: nowStamp } : prev));
  };

  const handleDeleteCase = async (caseId: string, reason: string = 'Salah input data keluhan') => {
    if (!currentUser) throw new Error('Unauthorized');
    await deleteCaseRecord(caseId, currentUser, reason);
    setCases((prev) => prev.filter((c) => c.id !== caseId));
    setSelectedCase((prev) => (prev && prev.id === caseId ? null : prev));
    setIsDetailModalOpen(false);
  };

  const handleCreateMasterCase = async (
    params: {
      masterCaseId: string;
      title: string;
      relationshipStatus: CaseRelationshipStatus;
      hrNotes?: string;
      sharedKeywords?: string[];
    },
    casesToLink: GrievanceCase[]
  ): Promise<MasterCaseGroup> => {
    if (!currentUser) throw new Error('Unauthorized');
    const created = await createMasterCaseGroup(params, casesToLink, currentUser);
    const idSet = new Set(created.linkedCaseIds);
    const nowStamp = created.updatedAt.substring(0, 16);
    setMasterCases((prev) => [created, ...prev.filter((g) => g.id !== created.id)]);
    setCases((prev) =>
      prev.map((c) =>
        idSet.has(c.id)
          ? {
              ...c,
              masterCaseId: created.id,
              masterCaseCode: created.masterCaseId,
              relationshipStatus: created.relationshipStatus,
              lastUpdate: nowStamp,
            }
          : c
      )
    );
    setSelectedCase((prev) =>
      prev && idSet.has(prev.id)
        ? {
            ...prev,
            masterCaseId: created.id,
            masterCaseCode: created.masterCaseId,
            relationshipStatus: created.relationshipStatus,
            lastUpdate: nowStamp,
          }
        : prev
    );
    return created;
  };

  const handleLinkCasesToMasterCase = async (
    group: MasterCaseGroup,
    casesToAdd: GrievanceCase[],
    relationshipStatus?: CaseRelationshipStatus,
    hrNotes?: string
  ): Promise<MasterCaseGroup> => {
    if (!currentUser) throw new Error('Unauthorized');
    const updated = await linkCasesToMasterCase(
      group,
      cases,
      casesToAdd,
      currentUser,
      relationshipStatus,
      hrNotes
    );
    const idSet = new Set(updated.linkedCaseIds);
    const nowStamp = updated.updatedAt.substring(0, 16);
    setMasterCases((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    setCases((prev) =>
      prev.map((c) =>
        idSet.has(c.id)
          ? {
              ...c,
              masterCaseId: updated.id,
              masterCaseCode: updated.masterCaseId,
              relationshipStatus: updated.relationshipStatus,
              lastUpdate: nowStamp,
            }
          : c
      )
    );
    setSelectedCase((prev) =>
      prev && idSet.has(prev.id)
        ? {
            ...prev,
            masterCaseId: updated.id,
            masterCaseCode: updated.masterCaseId,
            relationshipStatus: updated.relationshipStatus,
            lastUpdate: nowStamp,
          }
        : prev
    );
    return updated;
  };

  const handleUnlinkCase = async (
    group: MasterCaseGroup,
    targetCase: GrievanceCase,
    reason: string
  ): Promise<MasterCaseGroup> => {
    if (!currentUser) throw new Error('Unauthorized');
    const updated = await unlinkCaseFromMasterCase(group, targetCase, cases, currentUser, reason);
    const nowStamp = updated.updatedAt.substring(0, 16);
    setMasterCases((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    setCases((prev) =>
      prev.map((c) => {
        if (c.id === targetCase.id) {
          return {
            ...c,
            masterCaseId: null,
            masterCaseCode: null,
            relationshipStatus: 'Single Case',
            lastUpdate: nowStamp,
          };
        }
        if (updated.linkedCaseIds.length === 1 && c.id === updated.linkedCaseIds[0]) {
          return {
            ...c,
            relationshipStatus: 'Single Case',
            lastUpdate: nowStamp,
          };
        }
        return c;
      })
    );
    setSelectedCase((prev) =>
      prev && prev.id === targetCase.id
        ? {
            ...prev,
            masterCaseId: null,
            masterCaseCode: null,
            relationshipStatus: 'Single Case',
            lastUpdate: nowStamp,
          }
        : prev
    );
    return updated;
  };

  const handleUpdateMasterCase = async (
    group: MasterCaseGroup,
    updates: {
      title?: string;
      relationshipStatus?: CaseRelationshipStatus;
      hrNotes?: string;
    },
    reason?: string
  ): Promise<MasterCaseGroup> => {
    if (!currentUser) throw new Error('Unauthorized');
    const updated = await updateMasterCaseDetails(group, updates, currentUser, reason);
    const idSet = new Set(updated.linkedCaseIds);
    const nowStamp = updated.updatedAt.substring(0, 16);
    setMasterCases((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    if (updated.relationshipStatus !== group.relationshipStatus) {
      setCases((prev) =>
        prev.map((c) =>
          idSet.has(c.id)
            ? { ...c, relationshipStatus: updated.relationshipStatus, lastUpdate: nowStamp }
            : c
        )
      );
      setSelectedCase((prev) =>
        prev && idSet.has(prev.id)
          ? { ...prev, relationshipStatus: updated.relationshipStatus, lastUpdate: nowStamp }
          : prev
      );
    }
    return updated;
  };

  const handleDissolveMasterCase = async (group: MasterCaseGroup, reason: string): Promise<void> => {
    if (!currentUser) throw new Error('Unauthorized');
    await dissolveMasterCaseGroup(group, currentUser, reason);
    const idSet = new Set(group.linkedCaseIds);
    const nowStamp = new Date().toISOString().replace('T', ' ').substring(0, 16);
    setMasterCases((prev) =>
      prev.map((g) =>
        g.id === group.id
          ? {
              ...g,
              isDissolved: true,
              dissolvedAt: nowStamp,
              dissolvedBy: currentUser.displayName,
              dissolvedReason: reason,
            }
          : g
      )
    );
    setCases((prev) =>
      prev.map((c) =>
        idSet.has(c.id)
          ? {
              ...c,
              masterCaseId: null,
              masterCaseCode: null,
              relationshipStatus: 'Single Case',
              lastUpdate: nowStamp,
            }
          : c
      )
    );
    setSelectedCase((prev) =>
      prev && idSet.has(prev.id)
        ? {
            ...prev,
            masterCaseId: null,
            masterCaseCode: null,
            relationshipStatus: 'Single Case',
            lastUpdate: nowStamp,
          }
        : prev
    );
  };

  const handleImportCases = async (newCases: Partial<GrievanceCase>[]): Promise<number> => {
    if (!currentUser) throw new Error('Unauthorized');
    let count = 0;
    for (const item of newCases) {
      if (item.ticketId && item.complaintCategory) {
        const dateReceived = item.dateReceived || new Date().toISOString().substring(0, 10);
        const priority = item.priority || 'Major';
        const status = item.status || 'Open';
        const isClosed = status === 'Closed';
        const dueDate = item.dueDate || calculateDueDateFromGrievanceDate(dateReceived, priority);
        const closingDate = isClosed ? (item.closingDate || dateReceived) : null;

        await createCase({
          ticketId: item.ticketId,
          dateReceived,
          employeeName: item.employeeName || 'Imported Grievance',
          isAnonymous: item.isAnonymous ?? false,
          anonymousAlias: item.anonymousAlias || (item.isAnonymous ? 'Whistleblower' : undefined),
          department: item.department || 'Operations',
          complaintCategory: item.complaintCategory,
          priority,
          status,
          assignedPic: item.assignedPic || 'Unassigned',
          assignedPicId: item.assignedPicId || 'usr-pic-ops',
          assignedInvestigator: item.assignedInvestigator || '',
          assignedInvestigatorId: item.assignedInvestigatorId || '',
          progress: item.progress ?? (isClosed ? 100 : status === 'Action Taken' ? 75 : status === 'Investigation' ? 45 : 15),
          dueDate,
          closingDate,
          slaStatus: item.slaStatus || (isClosed ? 'Met' : 'On Track'),
          slaHoursLeft: isClosed ? 0 : (item.slaHoursLeft ?? 72),
          lastUpdate: new Date().toISOString().replace('T', ' ').substring(0, 16),
          description: item.description || 'Imported case data from company spreadsheet.',
          channelReceived: item.channelReceived || 'Online',
          createdBy: currentUser.email,
        }, currentUser);
        count++;
      }
    }

    await logAuditAction({
      userId: currentUser.id,
      userName: currentUser.displayName,
      userRole: currentUser.role,
      action: 'EXCEL_BATCH_IMPORT',
      details: `Successfully imported ${count} grievance records via spreadsheet parser.`,
    });

    return count;
  };

  const handleExport = (format: 'xlsx' | 'csv' = 'xlsx') => {
    exportCasesToExcel(filteredCases, format);
    if (currentUser) {
      logAuditAction({
        userId: currentUser.id,
        userName: currentUser.displayName,
        userRole: currentUser.role,
        action: 'EXCEL_EXPORT',
        details: `Exported ${filteredCases.length} case records to ${format.toUpperCase()} format.`,
      });
    }
  };

  const openCaseDetail = useCallback((
    c: GrievanceCase,
    tab: 'overview' | 'investigation' | 'root_cause' | 'action_plan' | 'communication' | 'evidence' | 'audit' = 'overview'
  ) => {
    setSelectedCase(c);
    setDetailActiveTab(tab);
    setIsDetailModalOpen(true);
    if (currentUser) {
      logAuditAction({
        userId: currentUser.id,
        userName: currentUser.displayName,
        userRole: currentUser.role,
        action: 'VIEW_CASE_DETAILS',
        caseId: c.id,
        ticketId: c.ticketId,
        details: `Viewed case ${c.ticketId} (${tab} view).`,
      });
    }
  }, [currentUser]);

  return (
    <CaseContext.Provider
      value={{
        cases,
        filteredCases,
        selectedCase,
        setSelectedCase,
        isDetailModalOpen,
        setIsDetailModalOpen,
        isNewCaseModalOpen,
        setIsNewCaseModalOpen,
        isImportModalOpen,
        setIsImportModalOpen,
        detailActiveTab,
        setDetailActiveTab,
        searchQuery,
        setSearchQuery,
        statusFilter,
        setStatusFilter,
        priorityFilter,
        setPriorityFilter,
        departmentFilter,
        setDepartmentFilter,
        categoryFilter,
        setCategoryFilter,
        resetFilters,
        handleCreateCase,
        handleUpdateCase,
        handleDeleteCase,
        handleImportCases,
        handleExport,
        openCaseDetail,
        syncStatus,
        handleSyncOffline,
        masterCases,
        activeMasterCases,
        handleCreateMasterCase,
        handleLinkCasesToMasterCase,
        handleUnlinkCase,
        handleUpdateMasterCase,
        handleDissolveMasterCase,
        stats,
      }}
    >
      {children}
    </CaseContext.Provider>
  );
};

export const useCases = () => {
  const context = useContext(CaseContext);
  if (!context) {
    throw new Error('useCases must be used within a CaseProvider');
  }
  return context;
};

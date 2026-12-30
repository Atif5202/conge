import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError, getAuthToken } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { LeaveRequestItem, PaginatedResult } from '../../shared/types';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { Input } from '../../shared/ui/Input';
import { Modal } from '../../shared/ui/Modal';
import { Select } from '../../shared/ui/Select';
import { Textarea } from '../../shared/ui/Textarea';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../../shared/ui/Toast';
import { ConfirmActionModal } from '../../shared/ui/ConfirmActionModal';
import { LeaveRequestFilters } from './components/LeaveRequestFilters';
import { LeaveRequestTable } from './components/LeaveRequestTable';
import { LeaveRequestDetail } from './components/LeaveRequestDetail';

interface AllLeaveRequestsPageProps {}

export function AllLeaveRequestsPage({}: AllLeaveRequestsPageProps) {
  const messages = getMessages('fr');
  const { user, refreshProfile } = useAuth();
  const { toast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(10);
  const [requests, setRequests] = useState<PaginatedResult<LeaveRequestItem> | null>(null);
  const [leaveTypes, setLeaveTypes] = useState<Array<{ id: number; label: string }>>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [startDateFilter, setStartDateFilter] = useState<string>('');
  const [endDateFilter, setEndDateFilter] = useState<string>('');

  // Modals
  const [viewModalOpen, setViewModalOpen] = useState<boolean>(false);
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState<boolean>(false);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<LeaveRequestItem | null>(null);

  // Edit form state
  const [editLeaveTypeId, setEditLeaveTypeId] = useState<string>('');
  const [editStartDate, setEditStartDate] = useState<string>('');
  const [editEndDate, setEditEndDate] = useState<string>('');
  const [editHalfDay, setEditHalfDay] = useState<'none' | 'morning' | 'afternoon'>('none');
  const [editReason, setEditReason] = useState<string>('');
  const [editLoading, setEditLoading] = useState<boolean>(false);

  const [exportLoading, setExportLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const handleExport = async () => {
    setExportLoading(true);
    try {
      const params = new URLSearchParams({
        page: '1',
        pageSize: '1000',
      });
      if (statusFilter) {
        params.set('status', statusFilter);
      }
      if (startDateFilter) {
        params.set('startDate', startDateFilter);
      }
      if (endDateFilter) {
        params.set('endDate', endDateFilter);
      }
      if (search) {
        params.set('search', search);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30_000);

      const res = await fetch(`/api/leave-requests/export?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${getAuthToken() ?? ''}`,
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const errorText = await res.text().catch(() => '');
        throw new Error(errorText || 'Échec de l\'export.');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mes-demandes-conges.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        toast({ type: 'error', message: 'L\'export a pris trop de temps. Veuillez réessayer.' });
      } else {
        toast({ type: 'error', message: err instanceof Error ? err.message : messages.app.unexpectedError });
      }
    } finally {
      setExportLoading(false);
    }
  };

  const loadLeaveTypes = useCallback(async () => {
    try {
      type LeaveTypeResponse = { items: Array<{ id: number; code: string; label: string }> };
      const res = await apiRequest<LeaveTypeResponse>('/leave-requests/types');
      setLeaveTypes(res.items.map((t) => ({ id: t.id, label: t.label })));
    } catch (err) {
      toast({
        type: 'error',
        message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError,
      });
    }
  }, [messages.app.unexpectedError, toast]);

  const loadRequests = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (statusFilter) {
        params.set('status', statusFilter);
      }
      if (startDateFilter) {
        params.set('startDate', startDateFilter);
      }
      if (endDateFilter) {
        params.set('endDate', endDateFilter);
      }
      if (search) {
        params.set('search', search);
      }

      const res = await apiRequest<PaginatedResult<LeaveRequestItem>>(
        `/leave-requests/mine?${params.toString()}`,
        { signal: controller.signal },
      );
      setRequests(res);
    } catch (err) {
      if (isAbortError(err)) {
        return;
      }
      toast({ type: 'error', message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError });
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [page, pageSize, search, statusFilter, startDateFilter, endDateFilter, messages.app.unexpectedError, toast]);

  useEffect(() => {
    void loadLeaveTypes();
    void loadRequests();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadLeaveTypes, loadRequests]);

  const handleCancel = async (requestId: number) => {
    try {
      const res = await apiRequest<{ request: LeaveRequestItem; refunded: boolean }>(
        `/leave-requests/${requestId}/cancel`,
        { method: 'POST' },
      );
      toast({
        type: 'success',
        message: res.refunded
          ? messages.leaveRequests.cancelRefundSuccess
          : messages.leaveRequests.cancelSuccess,
      });
      setPage(1);
      void loadRequests();
      await refreshProfile();
    } catch (err) {
      toast({ type: 'error', message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError });
    }
  };

  const handleConfirmCancel = (requestId: number) => {
    setConfirmCancelId(requestId);
    setConfirmCancelOpen(true);
  };

  const handleConfirmCancelConfirmed = async () => {
    if (confirmCancelId === null) return;
    setConfirmCancelOpen(false);
    setConfirmCancelId(null);
    await handleCancel(confirmCancelId);
  };

  const handleUpdate = async () => {
    if (!selectedRequest) return;
    setEditLoading(true);
    try {
      await apiRequest<LeaveRequestItem>(`/leave-requests/${selectedRequest.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          leaveTypeId: Number(editLeaveTypeId),
          startDate: editStartDate,
          endDate: editEndDate,
          halfDay: editHalfDay,
          reason: editReason,
        }),
      });
      toast({ type: 'success', message: messages.leaveRequests.updateSuccess });
      setEditModalOpen(false);
      setSelectedRequest(null);
      void loadRequests();
      await refreshProfile();
    } catch (err) {
      toast({ type: 'error', message: err instanceof ApiRequestError ? err.message : messages.app.unexpectedError });
    } finally {
      setEditLoading(false);
    }
  };

  const openEdit = (row: LeaveRequestItem) => {
    setSelectedRequest(row);
    setEditLeaveTypeId(String(row.leaveTypeId));
    setEditStartDate(row.startDate);
    setEditEndDate(row.endDate);
    setEditHalfDay(row.halfDay);
    setEditReason(row.reason);
    setEditModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            {messages.leaveRequests.allRequestsTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {messages.leaveRequests.allRequestsSubtitle}
          </p>
        </div>
        <Button
          icon={<ActionIcon name="export" />}
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleExport}
          disabled={exportLoading}
        >
          {exportLoading ? 'Export…' : 'Exporter CSV'}
        </Button>
      </div>

      {/* Filtres partagés */}
      <LeaveRequestFilters
        search={search}
        statusFilter={statusFilter}
        startDateFilter={startDateFilter}
        endDateFilter={endDateFilter}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        onStatusChange={(v) => {
          setStatusFilter(v);
          setPage(1);
        }}
        onStartDateChange={(v) => {
          setStartDateFilter(v);
          setPage(1);
        }}
        onEndDateChange={(v) => {
          setEndDateFilter(v);
          setPage(1);
        }}
        onReset={() => {
          setSearch('');
          setStatusFilter('');
          setStartDateFilter('');
          setEndDateFilter('');
          setPage(1);
        }}
      />

      {/* Table partagée */}
      <LeaveRequestTable
        rows={requests?.items ?? []}
        role="agent"
        loading={loading}
        emptyMessage={messages.leaveRequests.myRequestsEmpty}
        page={requests?.page ?? 1}
        totalPages={requests?.totalPages ?? 1}
        total={requests?.total ?? 0}
        onPageChange={setPage}
        onView={(requestId) => {
          const req = requests?.items.find((r) => r.id === requestId);
          if (req) {
            setSelectedRequest(req);
            setViewModalOpen(true);
          }
        }}
        onEdit={(requestId) => {
          const req = requests?.items.find((r) => r.id === requestId);
          if (req) {
            openEdit(req);
          }
        }}
        onConfirmCancel={handleConfirmCancel}
        onCancel={handleCancel}
      />

      {/* View Modal (utilise le composant partagé LeaveRequestDetail) */}
      <Modal
        open={viewModalOpen}
        title={messages.leaveRequests.modalTitle}
        onClose={() => {
          setViewModalOpen(false);
          setSelectedRequest(null);
        }}
      >
        {selectedRequest && <LeaveRequestDetail request={selectedRequest} />}
        {selectedRequest?.status === 'pending' && (
          <div className="pt-4 flex items-center gap-2">
            <Button
              icon={<ActionIcon name="edit" />}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setViewModalOpen(false);
                openEdit(selectedRequest);
              }}
            >
              {messages.leaveRequests.editAction}
            </Button>
            <Button
              icon={<ActionIcon name="cancel" />}
              type="button"
              variant="danger"
              size="sm"
              onClick={() => {
                setViewModalOpen(false);
                handleConfirmCancel(selectedRequest.id);
              }}
            >
              {messages.leaveRequests.cancelActionLabel}
            </Button>
          </div>
        )}
      </Modal>

      {/* Confirm Cancel Modal */}
      <ConfirmActionModal
        open={confirmCancelOpen}
        title="Annuler la demande"
        message="Êtes-vous sûr de vouloir annuler cette demande de congé ?"
        confirmLabel="Oui, annuler"
        cancelLabel="Non, garder"
        onConfirm={handleConfirmCancelConfirmed}
        onClose={() => setConfirmCancelOpen(false)}
      />

      {/* Edit Modal */}
      <Modal
        open={editModalOpen}
        title="Modifier la demande"
        onClose={() => {
          setEditModalOpen(false);
          setSelectedRequest(null);
        }}
      >
        {selectedRequest && (
          <div className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)] block">
                Type d'absence
              </label>
              <Select
                label=" "
                value={editLeaveTypeId}
                options={leaveTypes.map((t) => ({ value: String(t.id), label: t.label }))}
                onChange={(e) => setEditLeaveTypeId(e.target.value)}
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  Date de début
                </label>
                <Input
                  label=" "
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] block">
                  Date de fin
                </label>
                <Input
                  label=" "
                  type="date"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                  className="w-full"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-label)] block">
                Demi-journée
              </label>
              <Select
                label=" "
                value={editHalfDay}
                options={[
                  { value: 'none', label: messages.halfDay.none },
                  { value: 'morning', label: messages.halfDay.morning },
                  { value: 'afternoon', label: messages.halfDay.afternoon },
                ]}
                onChange={(e) => setEditHalfDay(e.target.value as 'none' | 'morning' | 'afternoon')}
                className="w-full"
              />
            </div>

            <Textarea
              label="Motif"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              rows={3}
              placeholder="Précisez le motif de votre absence"
            />
          </div>
        )}
        <div className="pt-4 flex items-center justify-end gap-2">
          <Button
            icon={<ActionIcon name="cancel" />}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setEditModalOpen(false);
              setSelectedRequest(null);
            }}
            disabled={editLoading}
          >
            Annuler
          </Button>
          <Button
            icon={<ActionIcon name="save" />}
            type="button"
            variant="danger"
            size="sm"
            onClick={handleUpdate}
            disabled={editLoading || !selectedRequest}
          >
            {editLoading ? 'Enregistrement...' : 'Enregistrer les modifications'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { SelectField } from '../../components/ui/SelectField';
import { useAuth } from '../auth/authContext';
import { toAuthServiceError } from '../../services/authService';
import { formatCount, formatDate } from './platformFormatters';
import {
  activatePlatformOnboarding,
  addPlatformOnboardingNote,
  fetchPlatformOnboardingCase,
  fetchPlatformOnboardingCases,
  retryPlatformOnboardingStep,
  setPlatformOnboardingStatus,
  updatePlatformOnboardingCase,
} from './platformService';
import {
  DataTable,
  PageIntro,
  ResourcePanel,
  SectionCard,
  StateBadge,
} from './platformUi';

const stageOptions = [
  { value: 'discovery', label: 'Discovery' },
  { value: 'catalogue', label: 'Catalogue' },
  { value: 'storefront', label: 'Storefront' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'verification', label: 'Verification' },
  { value: 'needs_attention', label: 'Needs attention' },
  { value: 'activated', label: 'Activated' },
  { value: 'blocked', label: 'Blocked' },
];

const priorityOptions = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

const whatsappPathOptions = [
  { value: 'not_selected', label: 'Not selected' },
  { value: 'business_app', label: 'Business app' },
  { value: 'regular_messenger', label: 'Regular messenger' },
  { value: 'new_number', label: 'New number' },
  { value: 'skip', label: 'Skipped' },
];

const whatsappStatusOptions = [
  { value: 'not_connected', label: 'Not connected' },
  { value: 'waiting_owner_authorization', label: 'Waiting for owner' },
  { value: 'checking_eligibility', label: 'Checking eligibility' },
  { value: 'connecting', label: 'Connecting' },
  { value: 'connected', label: 'Connected' },
  { value: 'needs_attention', label: 'Needs attention' },
  { value: 'reconnection_required', label: 'Reconnection required' },
  { value: 'failed', label: 'Failed' },
];

const authorizationOptions = [
  { value: 'not_requested', label: 'Not requested' },
  { value: 'requested', label: 'Requested' },
  { value: 'approved', label: 'Approved' },
  { value: 'declined', label: 'Declined' },
];

const retrySteps = ['whatsapp', 'storefront', 'catalogue', 'images', 'payments', 'ai'];

const initialCaseForm = Object.freeze({
  stage: '',
  priority: '',
  assignedTo: '',
  ownerAuthorization: '',
  failureReason: '',
  notes: '',
});

const initialStatusForm = Object.freeze({
  whatsappPath: '',
  whatsappStatus: '',
  ownerApprovedMigration: false,
});

function Diagnostic({ label, children }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-1 text-sm text-slate-900">{children}</div>
    </div>
  );
}

function syncForms(detail) {
  return {
    caseForm: {
      stage: detail?.case?.stage ?? '',
      priority: detail?.case?.priority ?? '',
      assignedTo: detail?.case?.assigned_to ?? '',
      ownerAuthorization: detail?.case?.owner_authorization ?? '',
      failureReason: detail?.case?.failure_reason ?? '',
      notes: detail?.case?.notes ?? '',
    },
    statusForm: {
      whatsappPath: detail?.progress?.whatsapp_path ?? '',
      whatsappStatus: detail?.progress?.whatsapp_status ?? '',
      ownerApprovedMigration: Boolean(detail?.progress?.owner_approved_migration),
    },
  };
}

export default function PlatformOnboardingConsolePage() {
  const { platform } = useAuth();
  const canManage =
    Boolean(platform?.isSuperAdmin) ||
    Boolean(platform?.permissions?.includes('platform.onboarding.manage'));

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [listState, setState] = useState({ status: 'loading', rows: [], error: null });
  const [selectedId, setSelectedId] = useState(null);
  const [detailState, setDetailState] = useState({
    status: 'idle',
    detail: null,
    error: null,
  });
  const [caseForm, setCaseForm] = useState(initialCaseForm);
  const [statusForm, setStatusForm] = useState(initialStatusForm);
  const [noteBody, setNoteBody] = useState('');
  const [justification, setJustification] = useState('');
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [busy, setBusy] = useState(false);

  async function refreshList() {
    const rows = await fetchPlatformOnboardingCases({
      search: query,
      stage: stageFilter,
    });
    setState({ status: 'ready', rows, error: null });
  }

  async function loadDetail(businessId) {
    setDetailState((previous) => ({
      ...previous,
      status: 'loading',
      error: null,
    }));
    try {
      const detail = await fetchPlatformOnboardingCase(businessId);
      setDetailState({ status: 'ready', detail, error: null });
      const forms = syncForms(detail);
      setCaseForm(forms.caseForm);
      setStatusForm(forms.statusForm);
    } catch (error) {
      setDetailState({
        status: 'error',
        detail: null,
        error: toAuthServiceError(error).message,
      });
    }
  }

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setState((previous) => ({ ...previous, status: 'loading', error: null }));

      fetchPlatformOnboardingCases({ search: query, stage: stageFilter })
        .then((rows) => {
          if (active) setState({ status: 'ready', rows, error: null });
        })
        .catch((error) => {
          if (active) {
            setState({
              status: 'error',
              rows: [],
              error: toAuthServiceError(error).message,
            });
          }
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, stageFilter]);

  function closeDetail() {
    if (busy) return;
    setSelectedId(null);
    setDetailState({ status: 'idle', detail: null, error: null });
    setNoteBody('');
    setJustification('');
    setActionError(null);
    setActionSuccess(null);
  }

  function openDetail(row) {
    setSelectedId(row.business_id);
    setNoteBody('');
    setJustification('');
    setActionError(null);
    setActionSuccess(null);
    loadDetail(row.business_id);
  }

  async function runAction(action, message, reload) {
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await action();
      if (reload) await reload();
      await refreshList();
      setActionSuccess(message);
    } catch (error) {
      setActionError(toAuthServiceError(error).message);
    } finally {
      setBusy(false);
    }
  }

  function handleSearch(event) {
    event.preventDefault();
    setQuery(search.trim());
  }

  function handleSaveCase(event) {
    event.preventDefault();
    if (!selectedId || !canManage || busy) return;

    runAction(
      () =>
        updatePlatformOnboardingCase({
          businessId: selectedId,
          stage: caseForm.stage || null,
          priority: caseForm.priority || null,
          assignedTo: caseForm.assignedTo.trim() || null,
          clearAssignedTo: !caseForm.assignedTo.trim(),
          ownerAuthorization: caseForm.ownerAuthorization || null,
          failureReason: caseForm.failureReason,
          notes: caseForm.notes,
          justification,
        }),
      'Onboarding case updated.',
      () => loadDetail(selectedId),
    );
  }

  function handleSaveStatus(event) {
    event.preventDefault();
    if (!selectedId || !canManage || busy) return;

    runAction(
      () =>
        setPlatformOnboardingStatus({
          businessId: selectedId,
          whatsappPath: statusForm.whatsappPath || null,
          whatsappStatus: statusForm.whatsappStatus || null,
          ownerApprovedMigration: statusForm.ownerApprovedMigration,
          justification,
        }),
      'Onboarding progress updated.',
      () => loadDetail(selectedId),
    );
  }

  function handleAddNote(event) {
    event.preventDefault();
    if (!selectedId || !canManage || busy || !noteBody.trim()) return;

    runAction(
      () =>
        addPlatformOnboardingNote({
          businessId: selectedId,
          body: noteBody.trim(),
          justification,
        }),
      'Note added.',
      async () => {
        await loadDetail(selectedId);
        setNoteBody('');
      },
    );
  }

  function handleRetry(step) {
    if (!selectedId || !canManage || busy) return;

    runAction(
      () =>
        retryPlatformOnboardingStep({
          businessId: selectedId,
          step,
          justification,
        }),
      `Retried ${step}.`,
      () => loadDetail(selectedId),
    );
  }

  function handleActivate() {
    if (!selectedId || !canManage || busy) return;

    runAction(
      () =>
        activatePlatformOnboarding({
          businessId: selectedId,
          justification,
        }),
      'Merchant onboarding activated.',
      () => loadDetail(selectedId),
    );
  }

  const detail = detailState.detail;
  const ownerAuthorized =
    detail?.case?.owner_authorization === 'approved' ||
    Boolean(detail?.progress?.owner_approved_migration);

  const columns = [
    {
      key: 'business',
      label: 'Business',
      render: (row) => (
        <div>
          <button
            type="button"
            onClick={() => openDetail(row)}
            className="text-left text-sm font-semibold text-brand-700 hover:underline"
          >
            {row.business_name}
          </button>
          <p className="text-xs text-slate-500">{row.business_slug}</p>
        </div>
      ),
    },
    {
      key: 'stage',
      label: 'Stage',
      render: (row) => <StateBadge value={row.stage} />,
    },
    {
      key: 'progress',
      label: 'Progress',
      render: (row) => (
        <div className="space-y-1">
          <StateBadge value={row.whatsapp_status} />
          <p className="text-xs text-slate-500">
            {formatCount(row.visible_product_count)} visible products ·{' '}
            {formatCount(row.product_image_count)} images
          </p>
        </div>
      ),
    },
    {
      key: 'owner',
      label: 'Owner',
      render: (row) => (
        <div>
          <StateBadge value={row.owner_authorization} />
          <p className="mt-1 text-xs text-slate-500">
            {row.owner_email_masked ?? 'No owner email'}
          </p>
        </div>
      ),
    },
    {
      key: 'assignee',
      label: 'Assigned agent',
      render: (row) => row.assigned_to_name ?? 'Unassigned',
    },
    {
      key: 'store',
      label: 'Storefront',
      render: (row) => <StateBadge value={row.store_status} />,
    },
    {
      key: 'updated',
      label: 'Updated',
      render: (row) => formatDate(row.updated_at),
    },
  ];

  return (
    <div className="space-y-6">
      <PageIntro
        title="Merchant Onboarding"
        description="Investigate onboarding cases, verify readiness, record support work and activate merchants with an auditable trail."
        badge={canManage ? 'Staff management access' : 'Read-only investigation'}
      />

      {actionError ? (
        <Alert variant="error" title="Onboarding action failed">
          {actionError}
        </Alert>
      ) : null}
      {actionSuccess ? (
        <Alert variant="success" title="Done">
          {actionSuccess}
        </Alert>
      ) : null}

      <form
        onSubmit={handleSearch}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <FormField
          label="Search cases"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Business name, slug, id or owner"
          className="min-w-64 flex-1"
        />
        <SelectField
          label="Stage"
          value={stageFilter}
          onChange={(event) => setStageFilter(event.target.value)}
          options={stageOptions}
          placeholder="All stages"
          className="w-52"
        />
        <Button type="submit" variant="secondary" size="md">
          <Search className="h-4 w-4" aria-hidden="true" />
          Search
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="md"
          onClick={refreshList}
          disabled={listState.status === 'loading'}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      </form>

      <ResourcePanel
        state={listState}
        icon={Search}
        emptyTitle="No onboarding cases"
        emptyDescription="No businesses match the current search and stage filter."
      >
        <SectionCard
          title="Onboarding queue"
          description="Open a case to review diagnostics, update progress and record support actions."
        >
          <DataTable columns={columns} rows={listState.rows} rowKey={(row) => row.business_id} />
        </SectionCard>
      </ResourcePanel>

      {selectedId && detailState.status === 'loading' ? <p className="text-sm text-slate-500">Loading case…</p> : null}
      {selectedId && detailState.status === 'error' ? (
        <Alert variant="error" title="Case could not be loaded">
          {detailState.error}
        </Alert>
      ) : null}

      {selectedId && detailState.status === 'ready' && detail ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${detail.business.name} onboarding case`}
            className="mx-auto my-6 w-full max-w-6xl rounded-xl bg-white shadow-xl"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">
                  {detail.business.name}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {detail.business.slug} · {detail.business.country} ·{' '}
                  {detail.business.owner_email_masked ?? 'No owner email'}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={closeDetail}
                aria-label="Close onboarding case"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Close
              </Button>
            </div>

            <div className="space-y-5 px-6 py-5">
              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Diagnostic label="Stage">
                  <StateBadge value={detail.case.stage} />
                </Diagnostic>
                <Diagnostic label="WhatsApp">
                  <StateBadge value={detail.progress.whatsapp_status} />
                </Diagnostic>
                <Diagnostic label="Storefront">
                  <StateBadge value={detail.diagnostics.store_status} />
                </Diagnostic>
                <Diagnostic label="Owner authorization">
                  <StateBadge value={detail.case.owner_authorization} />
                </Diagnostic>
                <Diagnostic label="Visible products">
                  {formatCount(detail.diagnostics.visible_product_count)}
                </Diagnostic>
                <Diagnostic label="Ready images">
                  {formatCount(detail.diagnostics.product_image_count)}
                </Diagnostic>
                <Diagnostic label="Connection">
                  <StateBadge value={detail.diagnostics.whatsapp_connection_status} />
                </Diagnostic>
                <Diagnostic label="AI assistant">
                  <StateBadge
                    value={detail.diagnostics.ai_enabled ? 'configured' : 'not_configured'}
                  />
                </Diagnostic>
              </section>

              {detail.case.failure_reason ? (
                <Alert variant="warning" title="Failed step reason">
                  {detail.case.failure_reason}
                </Alert>
              ) : null}

              <div className="grid gap-5 lg:grid-cols-2">
                <form onSubmit={handleSaveCase} className="space-y-3">
                  <SelectField
                    label="Case stage"
                    value={caseForm.stage}
                    onChange={(event) =>
                      setCaseForm((previous) => ({ ...previous, stage: event.target.value }))
                    }
                    options={stageOptions}
                    placeholder="Keep current"
                    disabled={!canManage || busy}
                  />
                  <SelectField
                    label="Priority"
                    value={caseForm.priority}
                    onChange={(event) =>
                      setCaseForm((previous) => ({ ...previous, priority: event.target.value }))
                    }
                    options={priorityOptions}
                    placeholder="Keep current"
                    disabled={!canManage || busy}
                  />
                  <FormField
                    label="Assigned agent user id"
                    value={caseForm.assignedTo}
                    onChange={(event) =>
                      setCaseForm((previous) => ({ ...previous, assignedTo: event.target.value }))
                    }
                    placeholder="Leave empty to keep or clear"
                    disabled={!canManage || busy}
                  />
                  <SelectField
                    label="Owner authorization"
                    value={caseForm.ownerAuthorization}
                    onChange={(event) =>
                      setCaseForm((previous) => ({
                        ...previous,
                        ownerAuthorization: event.target.value,
                      }))
                    }
                    options={authorizationOptions}
                    placeholder="Keep current"
                    disabled={!canManage || busy}
                  />
                  <FormField
                    label="Failed step reason"
                    value={caseForm.failureReason}
                    onChange={(event) =>
                      setCaseForm((previous) => ({
                        ...previous,
                        failureReason: event.target.value,
                      }))
                    }
                    placeholder="No active failure"
                    disabled={!canManage || busy}
                  />
                  <FormField
                    label="Case notes"
                    value={caseForm.notes}
                    onChange={(event) =>
                      setCaseForm((previous) => ({ ...previous, notes: event.target.value }))
                    }
                    placeholder="Current support summary"
                    disabled={!canManage || busy}
                  />
                  <FormField
                    label="Justification"
                    value={justification}
                    onChange={(event) => setJustification(event.target.value)}
                    placeholder="Recorded in audit history"
                    disabled={!canManage || busy}
                  />
                  <Button type="submit" disabled={!canManage || busy}>
                    Save case
                  </Button>
                </form>

                <form onSubmit={handleSaveStatus} className="space-y-3">
                  <SelectField
                    label="WhatsApp setup path"
                    value={statusForm.whatsappPath}
                    onChange={(event) =>
                      setStatusForm((previous) => ({
                        ...previous,
                        whatsappPath: event.target.value,
                      }))
                    }
                    options={whatsappPathOptions}
                    placeholder="Keep current"
                    disabled={!canManage || busy}
                  />
                  <SelectField
                    label="WhatsApp status"
                    value={statusForm.whatsappStatus}
                    onChange={(event) =>
                      setStatusForm((previous) => ({
                        ...previous,
                        whatsappStatus: event.target.value,
                      }))
                    }
                    options={whatsappStatusOptions}
                    placeholder="Keep current"
                    disabled={!canManage || busy}
                  />
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={statusForm.ownerApprovedMigration}
                      onChange={(event) =>
                        setStatusForm((previous) => ({
                          ...previous,
                          ownerApprovedMigration: event.target.checked,
                        }))
                      }
                      disabled={!canManage || busy}
                      className="h-4 w-4 rounded border-slate-300 text-brand-600"
                    />
                    Owner approved migration
                  </label>
                  <Button type="submit" disabled={!canManage || busy}>
                    Save progress
                  </Button>

                  <div className="border-t border-slate-200 pt-3">
                    <p className="text-sm font-semibold text-slate-900">Retry failed steps</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {retrySteps.map((step) => (
                        <Button
                          key={step}
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={!canManage || busy}
                          onClick={() => handleRetry(step)}
                        >
                          Retry {step}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-slate-200 pt-3">
                    <Button
                      type="button"
                      disabled={!canManage || busy || !ownerAuthorized}
                      onClick={handleActivate}
                    >
                      Activate merchant
                    </Button>
                    {!ownerAuthorized ? (
                      <p className="mt-1 text-xs text-slate-500">
                        Confirm owner authorization before activation.
                      </p>
                    ) : null}
                  </div>
                </form>
              </div>

              <form onSubmit={handleAddNote} className="space-y-3">
                <FormField
                  label="Add support note"
                  value={noteBody}
                  onChange={(event) => setNoteBody(event.target.value)}
                  placeholder="What happened, what was checked, and what happens next"
                  disabled={!canManage || busy}
                />
                <Button type="submit" variant="secondary" disabled={!canManage || busy || !noteBody.trim()}>
                  Add note
                </Button>
              </form>

              <div className="grid gap-5 lg:grid-cols-2">
                <section>
                  <h3 className="text-sm font-semibold text-slate-900">Support notes</h3>
                  <div className="mt-2 space-y-2">
                    {detail.notes?.length ? (
                      detail.notes.map((note) => (
                        <div
                          key={note.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                        >
                          <p className="text-sm text-slate-700">{note.body}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {note.author ?? 'Platform staff'} · {formatDate(note.created_at)}
                          </p>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-slate-500">No support notes recorded.</p>
                    )}
                  </div>
                </section>

                <section>
                  <h3 className="text-sm font-semibold text-slate-900">Recent audit</h3>
                  <div className="mt-2 space-y-2">
                    {detail.audit?.length ? (
                      detail.audit.map((item, index) => (
                        <div
                          key={`${item.created_at}-${item.action}-${index}`}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                        >
                          <p className="text-sm font-medium text-slate-700">{item.action}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {formatDate(item.created_at)}
                          </p>
                          {item.justification ? (
                            <p className="mt-1 text-xs text-slate-600">{item.justification}</p>
                          ) : null}
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-slate-500">No onboarding audit actions yet.</p>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

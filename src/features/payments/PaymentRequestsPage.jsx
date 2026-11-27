import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { FormField } from '../../components/ui/FormField';
import { SelectField } from '../../components/ui/SelectField';
import {
  listPaymentRequests,
  resolvePaymentRequest,
  toPaymentServiceError,
} from '../../services/paymentService';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { useAuth } from '../auth/authContext';
import { canVerifyPayments } from './paymentUtils';

const STATUS_OPTIONS = [
  { value: '', label: 'All requests' },
  { value: 'pending', label: 'Pending' },
  { value: 'verification_requested', label: 'Verification requested' },
  { value: 'verified', label: 'Verified' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const ACTION_OPTIONS = [
  { value: 'verify', label: 'Verify payment' },
  { value: 'fail', label: 'Mark as failed' },
  { value: 'cancel', label: 'Cancel request' },
];

function requestStatusBadge(status) {
  if (status === 'verified') return { label: 'Verified', variant: 'success' };
  if (status === 'failed') return { label: 'Failed', variant: 'danger' };
  if (status === 'cancelled') return { label: 'Cancelled', variant: 'neutral' };
  if (status === 'verification_requested') {
    return { label: 'Verification requested', variant: 'warning' };
  }
  return { label: 'Pending', variant: 'brand' };
}

function methodLabel(method) {
  return String(method ?? '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export default function PaymentRequestsPage() {
  const { activeBusiness, activeMembership } = useAuth();
  const businessId = activeBusiness?.id;
  const canVerify = canVerifyPayments(activeMembership?.role);

  const [filters, setFilters] = useState({ status: '', search: '' });
  const [requests, setRequests] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [activeRequest, setActiveRequest] = useState(null);
  const [actionForm, setActionForm] = useState({
    action: 'verify',
    providerReference: '',
    note: '',
  });
  const [resolving, setResolving] = useState(false);

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const result = await listPaymentRequests({
        businessId,
        status: filters.status,
        search: filters.search,
      });
      setRequests(result.data);
      setCount(result.count);
      setError('');
    } catch (loadError) {
      setError(toPaymentServiceError(loadError).message);
    } finally {
      setLoading(false);
    }
  }, [businessId, filters.search, filters.status]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void load();
    }, filters.search ? 250 : 0);
    return () => window.clearTimeout(timeout);
  }, [load, filters.search]);

  const openAction = (request) => {
    setActiveRequest(request);
    setActionForm({
      action: 'verify',
      providerReference: request.providerReference ?? '',
      note: '',
    });
    setSuccess('');
    setError('');
  };

  const handleResolve = async () => {
    if (!activeRequest || !canVerify) return;
    setResolving(true);
    try {
      await resolvePaymentRequest({
        requestId: activeRequest.id,
        action: actionForm.action,
        providerReference: actionForm.providerReference,
        note: actionForm.note,
      });
      setSuccess(
        actionForm.action === 'verify'
          ? 'Payment verified and added to the payment history.'
          : 'Payment request updated.',
      );
      setActiveRequest(null);
      await load();
    } catch (resolveError) {
      setError(toPaymentServiceError(resolveError).message);
    } finally {
      setResolving(false);
    }
  };

  return (
    <section className="space-y-6" aria-labelledby="payment-requests-title">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="payment-requests-title"
              className="text-lg font-semibold tracking-tight text-slate-900"
            >
              Payment requests
            </h2>
            <Badge variant="brand">WhatsApp orders</Badge>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
            Review payments requested in chat. Confirm only after checking the
            money with the provider. Every action is saved in the audit log.
          </p>
        </div>
        <Link
          to="/payments"
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All payments
        </Link>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <Card>
        <CardHeader className="gap-3 border-b border-slate-100 sm:flex-row sm:items-end sm:justify-between">
          <CardTitle>Requests ({count})</CardTitle>
          <div className="grid gap-2 sm:grid-cols-2">
            <SelectField
              id="payment-request-status"
              label="Status"
              value={filters.status}
              onChange={(event) =>
                setFilters((current) => ({ ...current, status: event.target.value }))
              }
              options={STATUS_OPTIONS}
            />
            <FormField
              id="payment-request-search"
              label="Search"
              value={filters.search}
              onChange={(event) =>
                setFilters((current) => ({ ...current, search: event.target.value }))
              }
              placeholder="Order, customer or reference"
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading payment requests...
            </div>
          ) : requests.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No payment requests"
              description="Requests from WhatsApp checkout will appear here for verification."
            />
          ) : (
            requests.map((request) => {
              const badge = requestStatusBadge(request.status);
              return (
                <div
                  key={request.id}
                  className="rounded-xl border border-slate-200 p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-slate-900">
                          {request.orderNumber}
                        </p>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                        <Badge variant="neutral">{methodLabel(request.method)}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {request.customerName || 'Customer'} ·{' '}
                        {formatCurrency(request.amount, { currency: request.currency })}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Reference: {request.providerReference || 'Not provided'} ·{' '}
                        {formatDateTime(request.createdAt)}
                      </p>
                      {request.verifiedByName ? (
                        <p className="mt-1 text-xs text-slate-400">
                          Verified by {request.verifiedByName}
                          {request.verifiedAt
                            ? ` on ${formatDateTime(request.verifiedAt)}`
                            : ''}
                        </p>
                      ) : null}
                      {request.notes ? (
                        <p className="mt-2 text-sm text-slate-600">{request.notes}</p>
                      ) : null}
                    </div>
                    {canVerify && !['verified', 'refunded'].includes(request.status) ? (
                      <Button variant="secondary" size="sm" onClick={() => openAction(request)}>
                        Review
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {activeRequest ? (
        <Card>
          <CardHeader>
            <CardTitle>Review {activeRequest.orderNumber}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <SelectField
              id="payment-request-action"
              label="Decision"
              value={actionForm.action}
              onChange={(event) =>
                setActionForm((current) => ({ ...current, action: event.target.value }))
              }
              options={ACTION_OPTIONS}
            />
            <FormField
              id="payment-request-provider-reference"
              label="Provider reference"
              value={actionForm.providerReference}
              onChange={(event) =>
                setActionForm((current) => ({
                  ...current,
                  providerReference: event.target.value,
                }))
              }
              placeholder="Transaction reference from MTN, Airtel or the bank"
            />
            <FormField
              id="payment-request-note"
              label="Evidence or reason"
              value={actionForm.note}
              onChange={(event) =>
                setActionForm((current) => ({ ...current, note: event.target.value }))
              }
              placeholder="What did you check before deciding?"
            />
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleResolve} disabled={resolving}>
                {resolving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                Save decision
              </Button>
              <Button variant="secondary" onClick={() => setActiveRequest(null)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}

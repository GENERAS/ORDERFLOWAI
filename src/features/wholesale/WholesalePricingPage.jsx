import { useCallback, useEffect, useState } from 'react';
import { FileText, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { FormField } from '../../components/ui/FormField';
import { SelectField } from '../../components/ui/SelectField';
import { getProduct, listProducts } from '../../services/catalogueService';
import { searchCustomers } from '../../services/customerService';
import {
  createQuote,
  listPriceRules,
  listQuotes,
  resolveWholesalePrice,
  savePriceRule,
  updateQuoteStatus,
  WholesaleServiceError,
} from '../../services/wholesaleService';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { useAuth } from '../auth/authContext';

const RULE_STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

function errorMessage(error, fallback) {
  if (error instanceof WholesaleServiceError || error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

function statusBadge(status) {
  if (status === 'presented') return { label: 'Presented', variant: 'brand' };
  if (status === 'accepted') return { label: 'Accepted', variant: 'success' };
  if (status === 'rejected') return { label: 'Rejected', variant: 'danger' };
  if (status === 'expired') return { label: 'Expired', variant: 'warning' };
  return { label: status, variant: 'neutral' };
}

export default function WholesalePricingPage() {
  const { activeBusiness, activeMembership } = useAuth();
  const businessId = activeBusiness?.id;
  const canManage = ['owner', 'admin', 'manager'].includes(activeMembership?.role);
  const canCreate = ['owner', 'admin', 'manager', 'staff'].includes(activeMembership?.role);

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [rules, setRules] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [variantOptions, setVariantOptions] = useState({});
  const [quotePrices, setQuotePrices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingRule, setSavingRule] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);
  const [updatingQuoteId, setUpdatingQuoteId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [ruleForm, setRuleForm] = useState({
    productId: '',
    customerId: '',
    minQuantity: 1,
    unitPrice: '',
    status: 'active',
  });

  const [quoteForm, setQuoteForm] = useState({
    customerId: '',
    notes: '',
    validUntil: '',
    items: [{ productId: '', variantId: '', quantity: 1 }],
  });

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const [productResult, customerResult, ruleRows, quoteRows] = await Promise.all([
        listProducts({ businessId, status: 'active', pageSize: 100 }),
        searchCustomers({ businessId, pageSize: 100 }),
        listPriceRules(businessId),
        listQuotes(businessId),
      ]);
      setProducts(productResult.data ?? []);
      setCustomers(customerResult.data ?? []);
      setRules(ruleRows);
      setQuotes(quoteRows);
      setRuleForm((current) => ({
        ...current,
        productId: current.productId || productResult.data?.[0]?.id || '',
      }));
      setQuoteForm((current) => ({
        ...current,
        customerId: current.customerId || customerResult.data?.[0]?.id || '',
        items: current.items.map((item) => ({
          ...item,
          productId: item.productId || productResult.data?.[0]?.id || '',
        })),
      }));
      setError('');
    } catch (loadError) {
      setError(errorMessage(loadError, 'Wholesale pricing could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  useEffect(() => {
    const pending = quoteForm.items.filter((item) => item.productId);
    if (!businessId || !quoteForm.customerId || pending.length === 0) {
      const clearTimeout = window.setTimeout(() => setQuotePrices([]), 0);
      return () => window.clearTimeout(clearTimeout);
    }

    let active = true;
    const timeout = window.setTimeout(() => {
      Promise.all(
        pending.map(async (item) => {
          const product = products.find((entry) => entry.id === item.productId);
          const basePrice = Number(product?.price ?? 0);
          const unitPrice = await resolveWholesalePrice({
            businessId,
            customerId: quoteForm.customerId,
            productId: item.productId,
            quantity: item.quantity,
            basePrice,
          });
          return {
            productId: item.productId,
            variantId: item.variantId,
            quantity: Number(item.quantity) || 1,
            unitPrice,
            lineTotal: unitPrice * (Number(item.quantity) || 1),
            currency: product?.currency ?? activeBusiness?.currency,
          };
        }),
      )
        .then((rows) => {
          if (active) setQuotePrices(rows);
        })
        .catch((priceError) => {
          if (active) setError(errorMessage(priceError, 'Bulk prices could not be calculated.'));
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [activeBusiness?.currency, businessId, products, quoteForm.customerId, quoteForm.items]);

  if (!businessId) return null;

  const selectedRuleProduct = products.find((product) => product.id === ruleForm.productId);
  const quoteTotal = quotePrices.reduce((sum, row) => sum + row.lineTotal, 0);
  const quoteCurrency = quotePrices[0]?.currency ?? activeBusiness?.currency;

  const handleProductChange = async (index, productId) => {
    setQuoteForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index ? { productId, variantId: '', quantity: 1 } : item,
      ),
    }));

    if (!productId || variantOptions[productId]) return;
    try {
      const product = await getProduct({ businessId, productId });
      setVariantOptions((current) => ({
        ...current,
        [productId]: (product.variants ?? []).filter((variant) => variant.status === 'active'),
      }));
    } catch (variantError) {
      setError(errorMessage(variantError, 'Product variants could not be loaded.'));
    }
  };

  const handleSaveRule = async (event) => {
    event.preventDefault();
    if (!canManage || !ruleForm.productId) return;
    setSavingRule(true);
    setError('');
    setSuccess('');
    try {
      await savePriceRule({
        businessId,
        productId: ruleForm.productId,
        customerId: ruleForm.customerId,
        minQuantity: ruleForm.minQuantity,
        unitPrice: ruleForm.unitPrice,
        currency: selectedRuleProduct?.currency ?? activeBusiness?.currency,
        status: ruleForm.status,
      });
      setSuccess('Bulk price rule saved.');
      setRuleForm((current) => ({ ...current, minQuantity: 1, unitPrice: '', status: 'active' }));
      await load();
    } catch (saveError) {
      setError(errorMessage(saveError, 'The bulk price rule could not be saved.'));
    } finally {
      setSavingRule(false);
    }
  };

  const handleCreateQuote = async (event) => {
    event.preventDefault();
    if (!canCreate || !quoteForm.customerId) return;
    const items = quoteForm.items
      .filter((item) => item.productId)
      .map((item) => ({
        product_id: item.productId,
        variant_id: item.variantId || null,
        quantity: Number(item.quantity) || 1,
      }));

    if (items.length === 0) {
      setError('Add at least one product to the quote.');
      return;
    }

    setSavingQuote(true);
    setError('');
    setSuccess('');
    try {
      await createQuote({
        businessId,
        customerId: quoteForm.customerId,
        items,
        notes: quoteForm.notes,
        validUntil: quoteForm.validUntil ? new Date(quoteForm.validUntil).toISOString() : null,
      });
      setSuccess('Wholesale quote created with server-calculated bulk prices.');
      setQuoteForm((current) => ({
        ...current,
        notes: '',
        validUntil: '',
        items: [{ productId: products[0]?.id ?? '', variantId: '', quantity: 1 }],
      }));
      await load();
    } catch (quoteError) {
      setError(errorMessage(quoteError, 'The wholesale quote could not be created.'));
    } finally {
      setSavingQuote(false);
    }
  };

  const handleQuoteStatus = async (quote, status) => {
    setUpdatingQuoteId(quote.id);
    setError('');
    setSuccess('');
    try {
      const updated = await updateQuoteStatus(quote.id, status);
      setQuotes((current) => current.map((row) => (row.id === updated.id ? updated : row)));
      setSuccess(
        status === 'accepted'
          ? `Quote ${updated.quoteNumber} accepted and added to orders.`
          : `Quote ${updated.quoteNumber} updated.`,
      );
    } catch (statusError) {
      setError(errorMessage(statusError, 'The quote status could not be updated.'));
    } finally {
      setUpdatingQuoteId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-slate-900">Wholesale pricing</h1>
            <Badge variant="brand">B2B</Badge>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Set customer or volume-based prices, build quotes from verified catalogue prices,
            then convert an accepted quote into a normal order.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void load()} disabled={loading}>
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Bulk price rule</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleSaveRule}>
              <SelectField
                label="Product"
                required
                value={ruleForm.productId}
                options={products.map((product) => ({
                  value: product.id,
                  label: `${product.name} · ${formatCurrency(product.price, { currency: product.currency })}`,
                }))}
                onChange={(event) =>
                  setRuleForm((current) => ({ ...current, productId: event.target.value }))
                }
              />
              <SelectField
                label="Customer"
                value={ruleForm.customerId}
                placeholder="All customers"
                options={customers.map((customer) => ({ value: customer.id, label: customer.fullName }))}
                onChange={(event) =>
                  setRuleForm((current) => ({ ...current, customerId: event.target.value }))
                }
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Minimum quantity"
                  type="number"
                  required
                  min="1"
                  value={ruleForm.minQuantity}
                  onChange={(event) =>
                    setRuleForm((current) => ({ ...current, minQuantity: event.target.value }))
                  }
                />
                <FormField
                  label="Unit price"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={ruleForm.unitPrice}
                  onChange={(event) =>
                    setRuleForm((current) => ({ ...current, unitPrice: event.target.value }))
                  }
                />
              </div>
              <SelectField
                label="Status"
                value={ruleForm.status}
                options={RULE_STATUSES}
                onChange={(event) =>
                  setRuleForm((current) => ({ ...current, status: event.target.value }))
                }
              />
              <Button type="submit" disabled={!canManage || savingRule}>
                {savingRule ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Save price rule
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Create a wholesale quote</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleCreateQuote}>
              <SelectField
                label="Customer"
                required
                value={quoteForm.customerId}
                options={customers.map((customer) => ({ value: customer.id, label: customer.fullName }))}
                onChange={(event) =>
                  setQuoteForm((current) => ({ ...current, customerId: event.target.value }))
                }
              />
              {quoteForm.items.map((item, index) => {
                const selectedProduct = products.find((entry) => entry.id === item.productId);
                const variants = variantOptions[item.productId] ?? [];
                return (
                  <div key={`${index}-${item.productId}`} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1.4fr_1fr_0.7fr_auto]">
                    <SelectField
                      label="Product"
                      value={item.productId}
                      options={products.map((product) => ({
                        value: product.id,
                        label: `${product.name} · ${formatCurrency(product.price, { currency: product.currency })}`,
                      }))}
                      onChange={(event) => void handleProductChange(index, event.target.value)}
                    />
                    <SelectField
                      label="Variant"
                      value={item.variantId}
                      placeholder={variants.length ? 'Choose a variant' : 'No variants'}
                      disabled={variants.length === 0}
                      options={variants.map((variant) => ({
                        value: variant.id,
                        label: variant.name,
                      }))}
                      onChange={(event) =>
                        setQuoteForm((current) => ({
                          ...current,
                          items: current.items.map((row, rowIndex) =>
                            rowIndex === index ? { ...row, variantId: event.target.value } : row,
                          ),
                        }))
                      }
                    />
                    <FormField
                      label="Qty"
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={(event) =>
                        setQuoteForm((current) => ({
                          ...current,
                          items: current.items.map((row, rowIndex) =>
                            rowIndex === index ? { ...row, quantity: event.target.value } : row,
                          ),
                        }))
                      }
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className="self-end"
                      aria-label="Remove item"
                      disabled={quoteForm.items.length === 1}
                      onClick={() =>
                        setQuoteForm((current) => ({
                          ...current,
                          items: current.items.filter((_, rowIndex) => rowIndex !== index),
                        }))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                    {selectedProduct?.variantCount && !item.variantId ? (
                      <p className="text-xs text-amber-600 sm:col-span-4">Choose a variant for this product.</p>
                    ) : null}
                  </div>
                );
              })}
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setQuoteForm((current) => ({
                    ...current,
                    items: [
                      ...current.items,
                      { productId: products[0]?.id ?? '', variantId: '', quantity: 1 },
                    ],
                  }))
                }
              >
                <Plus className="h-4 w-4" />
                Add item
              </Button>
              <FormField
                label="Valid until"
                type="datetime-local"
                value={quoteForm.validUntil}
                onChange={(event) =>
                  setQuoteForm((current) => ({ ...current, validUntil: event.target.value }))
                }
              />
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="wholesale-quote-notes">
                  Notes
                </label>
                <textarea
                  id="wholesale-quote-notes"
                  rows="2"
                  value={quoteForm.notes}
                  onChange={(event) =>
                    setQuoteForm((current) => ({ ...current, notes: event.target.value }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-sm text-slate-600">Estimated total</span>
                <span className="text-sm font-semibold text-slate-900">
                  {formatCurrency(quoteTotal, { currency: quoteCurrency })}
                </span>
              </div>
              <Button type="submit" disabled={!canCreate || savingQuote}>
                {savingQuote ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                Create quote
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Bulk price rules</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-10 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : rules.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Product</th>
                    <th className="py-2 pr-4">Customer</th>
                    <th className="py-2 pr-4">Minimum qty</th>
                    <th className="py-2 pr-4">Unit price</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rules.map((rule) => (
                    <tr key={rule.id}>
                      <td className="py-3 pr-4 text-slate-700">{rule.productName}</td>
                      <td className="py-3 pr-4 text-slate-700">{rule.customerName}</td>
                      <td className="py-3 pr-4 text-slate-700">{rule.minQuantity}</td>
                      <td className="py-3 pr-4 text-slate-700">
                        {formatCurrency(rule.unitPrice, { currency: rule.currency })}
                      </td>
                      <td className="py-3">
                        <Badge variant={rule.status === 'active' ? 'success' : 'neutral'}>
                          {rule.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={FileText}
              title="No bulk price rules"
              description="Add a customer or volume-based price to start quoting wholesale orders."
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Wholesale quotes</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-10 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : quotes.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Quote</th>
                    <th className="py-2 pr-4">Customer</th>
                    <th className="py-2 pr-4">Items</th>
                    <th className="py-2 pr-4">Total</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quotes.map((quote) => {
                    const badge = statusBadge(quote.status);
                    return (
                      <tr key={quote.id}>
                        <td className="py-3 pr-4 text-slate-700">
                          {quote.quoteNumber}
                          <span className="block text-xs text-slate-400">
                            {formatDateTime(quote.createdAt)}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-slate-700">{quote.customerName}</td>
                        <td className="py-3 pr-4 text-slate-700">{quote.itemCount}</td>
                        <td className="py-3 pr-4 text-slate-700">
                          {formatCurrency(quote.total, { currency: quote.currency })}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                          {quote.acceptedOrderNumber ? (
                            <span className="block text-xs text-slate-400">
                              {quote.acceptedOrderNumber}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 text-right">
                          {canManage && quote.status === 'draft' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={updatingQuoteId === quote.id}
                              onClick={() => void handleQuoteStatus(quote, 'presented')}
                            >
                              Present
                            </Button>
                          ) : null}
                          {canManage && quote.status === 'presented' ? (
                            <Button
                              size="sm"
                              disabled={updatingQuoteId === quote.id}
                              onClick={() => void handleQuoteStatus(quote, 'accepted')}
                            >
                              Accept
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={FileText}
              title="No wholesale quotes"
              description="Create a quote from bulk prices and track it through acceptance."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

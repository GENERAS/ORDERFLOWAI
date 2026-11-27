import { useCallback, useEffect, useState } from 'react';
import { Loader2, PackageCheck, Plus, RefreshCw, Send, Trash2, Truck } from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { FormField } from '../../components/ui/FormField';
import { SelectField } from '../../components/ui/SelectField';
import { getProduct, listProducts } from '../../services/catalogueService';
import {
  createPurchaseOrder,
  createSupplier,
  DistributionServiceError,
  listPurchaseOrderItems,
  listPurchaseOrders,
  listSuppliers,
  receivePurchaseOrder,
  updatePurchaseOrderStatus,
} from '../../services/distributionService';
import { formatCurrency, formatDate } from '../../utils/format';
import { useAuth } from '../auth/authContext';

function errorMessage(error, fallback) {
  if (error instanceof DistributionServiceError || error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

function statusBadge(status) {
  if (status === 'sent') return { label: 'Sent', variant: 'brand' };
  if (status === 'partial') return { label: 'Partly received', variant: 'warning' };
  if (status === 'received') return { label: 'Received', variant: 'success' };
  if (status === 'cancelled') return { label: 'Cancelled', variant: 'danger' };
  return { label: 'Draft', variant: 'neutral' };
}

export default function DistributionPage() {
  const { activeBusiness, activeMembership } = useAuth();
  const businessId = activeBusiness?.id;
  const canManage = ['owner', 'admin', 'manager'].includes(activeMembership?.role);

  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [variantOptions, setVariantOptions] = useState({});
  const [selectedPoId, setSelectedPoId] = useState(null);
  const [poItems, setPoItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [updatingPoId, setUpdatingPoId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [supplierForm, setSupplierForm] = useState({
    name: '',
    contactName: '',
    email: '',
    phone: '',
    paymentTerms: '',
  });

  const [orderForm, setOrderForm] = useState({
    supplierId: '',
    expectedDate: '',
    notes: '',
    items: [{ productId: '', variantId: '', quantity: 1, unitCost: '' }],
  });

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const [productResult, supplierRows, orderRows] = await Promise.all([
        listProducts({ businessId, status: 'active', pageSize: 100 }),
        listSuppliers(businessId),
        listPurchaseOrders(businessId),
      ]);
      setProducts(productResult.data ?? []);
      setSuppliers(supplierRows);
      setPurchaseOrders(orderRows);
      setOrderForm((current) => ({
        ...current,
        supplierId: current.supplierId || supplierRows[0]?.id || '',
        items: current.items.map((item) => ({
          ...item,
          productId: item.productId || productResult.data?.[0]?.id || '',
        })),
      }));
      setError('');
    } catch (loadError) {
      setError(errorMessage(loadError, 'Distribution records could not be loaded.'));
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

  if (!businessId) return null;

  const selectedPo = purchaseOrders.find((order) => order.id === selectedPoId);

  const handleProductChange = async (index, productId) => {
    setOrderForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index
          ? { productId, variantId: '', quantity: 1, unitCost: item.unitCost }
          : item,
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

  const handleCreateSupplier = async (event) => {
    event.preventDefault();
    if (!canManage) return;
    setSavingSupplier(true);
    setError('');
    setSuccess('');
    try {
      await createSupplier({ businessId, ...supplierForm });
      setSuccess('Supplier added.');
      setSupplierForm({
        name: '',
        contactName: '',
        email: '',
        phone: '',
        paymentTerms: '',
      });
      await load();
    } catch (supplierError) {
      setError(errorMessage(supplierError, 'The supplier could not be created.'));
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleCreateOrder = async (event) => {
    event.preventDefault();
    if (!canManage || !orderForm.supplierId) return;
    const items = orderForm.items
      .filter((item) => item.productId)
      .map((item) => ({
        product_id: item.productId,
        variant_id: item.variantId || null,
        quantity: Number(item.quantity) || 1,
        unit_cost: Number(item.unitCost) || 0,
      }));

    if (items.length === 0) {
      setError('Add at least one product to the purchase order.');
      return;
    }

    setSavingOrder(true);
    setError('');
    setSuccess('');
    try {
      await createPurchaseOrder({
        businessId,
        supplierId: orderForm.supplierId,
        items,
        expectedDate: orderForm.expectedDate || null,
        notes: orderForm.notes,
      });
      setSuccess('Purchase order created as a draft.');
      setOrderForm((current) => ({
        ...current,
        expectedDate: '',
        notes: '',
        items: [{ productId: products[0]?.id ?? '', variantId: '', quantity: 1, unitCost: '' }],
      }));
      await load();
    } catch (orderError) {
      setError(errorMessage(orderError, 'The purchase order could not be created.'));
    } finally {
      setSavingOrder(false);
    }
  };

  const handleViewItems = async (order) => {
    setError('');
    setSuccess('');
    setSelectedPoId(order.id);
    setPoItems([]);
    try {
      setPoItems(await listPurchaseOrderItems(order.id));
    } catch (itemsError) {
      setError(errorMessage(itemsError, 'Purchase order items could not be loaded.'));
    }
  };

  const handleSend = async (order) => {
    setUpdatingPoId(order.id);
    setError('');
    setSuccess('');
    try {
      await updatePurchaseOrderStatus(order.id, 'sent');
      setSuccess(`${order.poNumber} sent to the supplier.`);
      await load();
    } catch (sendError) {
      setError(errorMessage(sendError, 'The purchase order could not be sent.'));
    } finally {
      setUpdatingPoId(null);
    }
  };

  const handleReceiveAll = async () => {
    if (!selectedPo || !poItems.length) return;
    const items = poItems
      .map((item) => ({
        item_id: item.id,
        quantity: item.quantityOrdered - item.quantityReceived,
      }))
      .filter((item) => item.quantity > 0);

    if (items.length === 0) {
      setError('This purchase order has already been fully received.');
      return;
    }

    setUpdatingPoId(selectedPo.id);
    setError('');
    setSuccess('');
    try {
      await receivePurchaseOrder(selectedPo.id, items);
      setSuccess(`${selectedPo.poNumber} stock receipt recorded in inventory.`);
      await load();
      setPoItems(await listPurchaseOrderItems(selectedPo.id));
    } catch (receiveError) {
      setError(errorMessage(receiveError, 'The stock receipt could not be recorded.'));
    } finally {
      setUpdatingPoId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-slate-900">Distribution</h1>
            <Badge variant="brand">Supply chain</Badge>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Manage suppliers, purchase orders and stock receipts. Received items flow into the
            same inventory records used by the rest of the workspace.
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
            <CardTitle>Add a supplier</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleCreateSupplier}>
              <FormField
                label="Supplier name"
                required
                value={supplierForm.name}
                onChange={(event) =>
                  setSupplierForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Supplier or manufacturer"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Contact person"
                  value={supplierForm.contactName}
                  onChange={(event) =>
                    setSupplierForm((current) => ({ ...current, contactName: event.target.value }))
                  }
                />
                <FormField
                  label="Phone"
                  value={supplierForm.phone}
                  onChange={(event) =>
                    setSupplierForm((current) => ({ ...current, phone: event.target.value }))
                  }
                />
              </div>
              <FormField
                label="Email"
                type="email"
                value={supplierForm.email}
                onChange={(event) =>
                  setSupplierForm((current) => ({ ...current, email: event.target.value }))
                }
              />
              <FormField
                label="Payment terms"
                value={supplierForm.paymentTerms}
                onChange={(event) =>
                  setSupplierForm((current) => ({ ...current, paymentTerms: event.target.value }))
                }
                placeholder="Net 7, deposit required, cash on delivery"
              />
              <Button type="submit" disabled={!canManage || savingSupplier}>
                {savingSupplier ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Add supplier
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Create a purchase order</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleCreateOrder}>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Supplier"
                  required
                  value={orderForm.supplierId}
                  options={suppliers
                    .filter((supplier) => supplier.status === 'active')
                    .map((supplier) => ({ value: supplier.id, label: supplier.name }))}
                  onChange={(event) =>
                    setOrderForm((current) => ({ ...current, supplierId: event.target.value }))
                  }
                />
                <FormField
                  label="Expected date"
                  type="date"
                  value={orderForm.expectedDate}
                  onChange={(event) =>
                    setOrderForm((current) => ({ ...current, expectedDate: event.target.value }))
                  }
                />
              </div>
              {orderForm.items.map((item, index) => {
                const selectedProduct = products.find((entry) => entry.id === item.productId);
                const variants = variantOptions[item.productId] ?? [];
                return (
                  <div key={`${index}-${item.productId}`} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1.3fr_1fr_0.7fr_0.8fr_auto]">
                    <SelectField
                      label="Product"
                      value={item.productId}
                      options={products.map((product) => ({ value: product.id, label: product.name }))}
                      onChange={(event) => void handleProductChange(index, event.target.value)}
                    />
                    <SelectField
                      label="Variant"
                      value={item.variantId}
                      placeholder={variants.length ? 'Choose a variant' : 'No variants'}
                      disabled={variants.length === 0}
                      options={variants.map((variant) => ({ value: variant.id, label: variant.name }))}
                      onChange={(event) =>
                        setOrderForm((current) => ({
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
                        setOrderForm((current) => ({
                          ...current,
                          items: current.items.map((row, rowIndex) =>
                            rowIndex === index ? { ...row, quantity: event.target.value } : row,
                          ),
                        }))
                      }
                    />
                    <FormField
                      label="Unit cost"
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.unitCost}
                      onChange={(event) =>
                        setOrderForm((current) => ({
                          ...current,
                          items: current.items.map((row, rowIndex) =>
                            rowIndex === index ? { ...row, unitCost: event.target.value } : row,
                          ),
                        }))
                      }
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className="self-end"
                      aria-label="Remove item"
                      disabled={orderForm.items.length === 1}
                      onClick={() =>
                        setOrderForm((current) => ({
                          ...current,
                          items: current.items.filter((_, rowIndex) => rowIndex !== index),
                        }))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                    {selectedProduct?.variantCount && !item.variantId ? (
                      <p className="text-xs text-amber-600 sm:col-span-5">Choose a variant for this product.</p>
                    ) : null}
                  </div>
                );
              })}
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setOrderForm((current) => ({
                    ...current,
                    items: [
                      ...current.items,
                      {
                        productId: products[0]?.id ?? '',
                        variantId: '',
                        quantity: 1,
                        unitCost: '',
                      },
                    ],
                  }))
                }
              >
                <Plus className="h-4 w-4" />
                Add item
              </Button>
              <FormField
                label="Notes"
                value={orderForm.notes}
                onChange={(event) =>
                  setOrderForm((current) => ({ ...current, notes: event.target.value }))
                }
              />
              <Button type="submit" disabled={!canManage || savingOrder}>
                {savingOrder ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                Create purchase order
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Purchase orders</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-10 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : purchaseOrders.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Order</th>
                    <th className="py-2 pr-4">Supplier</th>
                    <th className="py-2 pr-4">Received</th>
                    <th className="py-2 pr-4">Total</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchaseOrders.map((order) => {
                    const badge = statusBadge(order.status);
                    return (
                      <tr key={order.id}>
                        <td className="py-3 pr-4 text-slate-700">
                          {order.poNumber}
                          <span className="block text-xs text-slate-400">
                            {order.expectedDate ? formatDate(order.expectedDate) : 'No expected date'}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-slate-700">{order.supplierName}</td>
                        <td className="py-3 pr-4 text-slate-700">
                          {order.quantityReceived} / {order.quantityOrdered}
                        </td>
                        <td className="py-3 pr-4 text-slate-700">
                          {formatCurrency(order.total, { currency: order.currency })}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleViewItems(order)}
                          >
                            Items
                          </Button>
                          {canManage && order.status === 'draft' ? (
                            <Button
                              size="sm"
                              className="ml-2"
                              disabled={updatingPoId === order.id}
                              onClick={() => void handleSend(order)}
                            >
                              <Send className="h-3.5 w-3.5" />
                              Send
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
              icon={Truck}
              title="No purchase orders"
              description="Add a supplier and create a purchase order to start receiving stock."
            />
          )}
        </CardContent>
      </Card>

      {selectedPo ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>{selectedPo.poNumber} items</CardTitle>
              {canManage && ['sent', 'partial'].includes(selectedPo.status) ? (
                <Button
                  size="sm"
                  disabled={updatingPoId === selectedPo.id}
                  onClick={() => void handleReceiveAll()}
                >
                  <PackageCheck className="h-4 w-4" />
                  Receive all remaining
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            {poItems.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Product</th>
                      <th className="py-2 pr-4">SKU</th>
                      <th className="py-2 pr-4">Ordered</th>
                      <th className="py-2 pr-4">Received</th>
                      <th className="py-2">Unit cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {poItems.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 pr-4 text-slate-700">
                          {item.productName}
                          {item.variantName ? (
                            <span className="block text-xs text-slate-400">{item.variantName}</span>
                          ) : null}
                        </td>
                        <td className="py-3 pr-4 text-slate-500">{item.sku || '—'}</td>
                        <td className="py-3 pr-4 text-slate-700">{item.quantityOrdered}</td>
                        <td className="py-3 pr-4 text-slate-700">{item.quantityReceived}</td>
                        <td className="py-3 text-slate-700">
                          {formatCurrency(item.unitCost, { currency: selectedPo.currency })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Loading purchase order items…</p>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Send, ShieldCheck } from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card';
import { FormField } from '../../components/ui/FormField';
import { controlClasses, hintClasses, labelClasses } from '../../components/ui/formStyles';
import {
  dispatchCommerceNotifications,
  getWhatsappCommerceSettings,
  updateWhatsappCommerceSettings,
  WHATSAPP_PAYMENT_METHODS,
} from '../../services/whatsappCommerceService';

const CURRENCIES = ['RWF', 'USD', 'KES', 'UGX', 'TZS'];

const EMPTY_FORM = {
  enabled: false,
  greeting: 'Hi! I can help you browse products, answer questions and place an order.',
  paymentMethods: ['pay_at_shop'],
  deliveryFee: '0',
  currency: 'RWF',
  autoReply: true,
  handoffEnabled: true,
  notificationEmail: '',
  notifyOnOrder: true,
  notifyOnPayment: true,
  notifyOnStatus: true,
};

function toForm(settings) {
  if (!settings || typeof settings !== 'object') return EMPTY_FORM;
  return {
    enabled: Boolean(settings.enabled),
    greeting: String(settings.greeting ?? EMPTY_FORM.greeting),
    paymentMethods: Array.isArray(settings.payment_methods) && settings.payment_methods.length
      ? settings.payment_methods
      : ['pay_at_shop'],
    deliveryFee: String(settings.delivery_fee ?? 0),
    currency: String(settings.currency ?? 'RWF'),
    autoReply: settings.auto_reply !== false,
    handoffEnabled: settings.handoff_enabled !== false,
    notificationEmail: String(settings.notification_email ?? ''),
    notifyOnOrder: settings.notify_on_order !== false,
    notifyOnPayment: settings.notify_on_payment !== false,
    notifyOnStatus: settings.notify_on_status !== false,
  };
}

function Checkbox({ id, label, checked, onChange, disabled = false }) {
  return (
    <label htmlFor={id} className="flex items-start gap-2.5 text-sm text-slate-700">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
      />
      <span>{label}</span>
    </label>
  );
}

export default function WhatsAppCommerceSettingsCard({ businessId, canManage, connected }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const settings = await getWhatsappCommerceSettings(businessId);
      setForm(toForm(settings));
      setError('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Settings could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const disabled = !businessId || !canManage || loading || saving;
  const currencies = useMemo(() => (
    CURRENCIES.includes(form.currency) ? CURRENCIES : [form.currency, ...CURRENCIES]
  ), [form.currency]);

  const setField = useCallback((field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  }, []);

  const togglePaymentMethod = useCallback((method) => {
    setForm((current) => ({
      ...current,
      paymentMethods: current.paymentMethods.includes(method)
        ? current.paymentMethods.filter((item) => item !== method)
        : [...current.paymentMethods, method],
    }));
  }, []);

  const handleSave = async (event) => {
    event.preventDefault();
    if (!businessId || !canManage || saving || form.paymentMethods.length === 0) return;

    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const saved = await updateWhatsappCommerceSettings(businessId, form);
      setForm(toForm(saved));
      setSuccess('WhatsApp selling settings were saved.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleDispatch = async () => {
    if (!businessId || !canManage || dispatching) return;
    setDispatching(true);
    setError('');
    setSuccess('');
    try {
      const result = await dispatchCommerceNotifications(businessId);
      setSuccess(`Email notifications processed: ${result.sent ?? 0} sent, ${result.failed ?? 0} failed.`);
    } catch (dispatchError) {
      setError(dispatchError instanceof Error ? dispatchError.message : 'Notifications could not be sent.');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>WhatsApp selling assistant</CardTitle>
            <CardDescription>
              Let customers browse grounded products, ask questions and place orders in the same chat.
            </CardDescription>
          </div>
          <Badge variant={connected && form.enabled ? 'success' : 'neutral'}>
            {connected && form.enabled ? 'Active' : form.enabled ? 'Waiting for connection' : 'Off'}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-5">
          {error ? <Alert variant="error">{error}</Alert> : null}
          {success ? <Alert variant="success">{success}</Alert> : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Checkbox
              id="whatsapp-commerce-enabled"
              label=" Enable WhatsApp selling"
              checked={form.enabled}
              disabled={disabled}
              onChange={(value) => setField('enabled', value)}
            />
            <Checkbox
              id="whatsapp-commerce-auto-reply"
              label=" Reply automatically to product questions"
              checked={form.autoReply}
              disabled={disabled}
              onChange={(value) => setField('autoReply', value)}
            />
            <Checkbox
              id="whatsapp-commerce-handoff"
              label=" Allow customers to request a person"
              checked={form.handoffEnabled}
              disabled={disabled}
              onChange={(value) => setField('handoffEnabled', value)}
            />
            <Checkbox
              id="whatsapp-commerce-notify-order"
              label=" Email the seller about new orders"
              checked={form.notifyOnOrder}
              disabled={disabled}
              onChange={(value) => setField('notifyOnOrder', value)}
            />
            <Checkbox
              id="whatsapp-commerce-notify-payment"
              label=" Email the seller about payment requests"
              checked={form.notifyOnPayment}
              disabled={disabled}
              onChange={(value) => setField('notifyOnPayment', value)}
            />
            <Checkbox
              id="whatsapp-commerce-notify-status"
              label=" Email the seller about order status changes"
              checked={form.notifyOnStatus}
              disabled={disabled}
              onChange={(value) => setField('notifyOnStatus', value)}
            />
          </div>

          <div>
            <label htmlFor="whatsapp-commerce-greeting" className={labelClasses}>
              Greeting
            </label>
            <textarea
              id="whatsapp-commerce-greeting"
              rows={3}
              value={form.greeting}
              disabled={disabled}
              onChange={(event) => setField('greeting', event.target.value)}
              className={`${controlClasses} mt-1.5 resize-y`}
            />
            <p className={hintClasses}>Use a short greeting. Product answers always come from your catalogue.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="whatsapp-commerce-currency" className={labelClasses}>
                Currency
              </label>
              <select
                id="whatsapp-commerce-currency"
                value={form.currency}
                disabled={disabled}
                onChange={(event) => setField('currency', event.target.value)}
                className={`${controlClasses} mt-1.5`}
              >
                {currencies.map((currency) => (
                  <option key={currency} value={currency}>{currency}</option>
                ))}
              </select>
            </div>
            <FormField
              id="whatsapp-commerce-delivery-fee"
              label="Delivery fee"
              type="number"
              min="0"
              step="0.01"
              value={form.deliveryFee}
              disabled={disabled}
              onChange={(event) => setField('deliveryFee', event.target.value)}
            />
          </div>

          <div>
            <p className={labelClasses}>Payment methods customers can choose</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {WHATSAPP_PAYMENT_METHODS.map((method) => (
                <Checkbox
                  key={method.value}
                  id={`whatsapp-commerce-payment-${method.value}`}
                  label={method.label}
                  checked={form.paymentMethods.includes(method.value)}
                  disabled={disabled}
                  onChange={() => togglePaymentMethod(method.value)}
                />
              ))}
            </div>
            {form.paymentMethods.length === 0 ? (
              <p className="text-xs font-medium text-red-600">Choose at least one payment method.</p>
            ) : null}
          </div>

          <FormField
            id="whatsapp-commerce-email"
            label="Seller notification email"
            type="email"
            value={form.notificationEmail}
            disabled={disabled}
            placeholder="sales@example.com"
            onChange={(event) => setField('notificationEmail', event.target.value)}
            hint="Optional. Used only for order and payment alerts."
          />

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
            <Button type="submit" disabled={disabled || form.paymentMethods.length === 0}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {saving ? 'Saving...' : 'Save selling settings'}
            </Button>
            <Button
              variant="secondary"
              onClick={handleDispatch}
              disabled={!businessId || !canManage || dispatching}
            >
              {dispatching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
              Send pending emails
            </Button>
          </div>

          <p className="flex items-start gap-2 text-xs text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Access tokens and email API keys stay in Edge Function secrets. Never paste them here; use official WhatsApp signup above.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

import { useState } from 'react';
import { ArrowRight, Check, Smartphone, Store, UserRound } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';

const PATHS = [
  {
    id: 'business_app',
    title: 'Connect your existing WhatsApp Business number',
    description:
      'Keep the number your customers already know. Meta decides if this number can be connected while you continue using the WhatsApp Business App.',
    icon: Smartphone,
  },
  {
    id: 'regular_messenger',
    title: 'Connect an existing personal WhatsApp number',
    description:
      'We check the official migration options first. A personal Messenger number may need to change app or lose some app features. Nothing changes until you approve it.',
    icon: UserRound,
  },
  {
    id: 'new_number',
    title: 'Connect a new business number',
    description:
      'Create a dedicated number for this workspace. Phone verification or business verification may be needed by Meta.',
    icon: Check,
  },
];

function connectionBadge(status) {
  if (status === 'connected') return { label: 'Connected', variant: 'success' };
  if (status === 'waiting_owner_authorization') {
    return { label: 'Waiting for owner approval', variant: 'warning' };
  }
  if (status === 'checking_eligibility') {
    return { label: 'Checking eligibility', variant: 'brand' };
  }
  if (status === 'connecting') return { label: 'Connecting', variant: 'brand' };
  if (status === 'failed') return { label: 'Needs attention', variant: 'danger' };
  if (status === 'reconnection_required') {
    return { label: 'Reconnection required', variant: 'danger' };
  }
  return { label: 'Not connected', variant: 'neutral' };
}

export default function WhatsAppConnectionPaths({
  progress,
  canManage,
  canConnect,
  connected,
  connecting,
  onConnect,
  onSkip,
}) {
  const [selectedPath, setSelectedPath] = useState('');
  const [approvedMigration, setApprovedMigration] = useState(false);
  const status = connected ? 'connected' : progress?.whatsappStatus || 'not_connected';
  const badge = connectionBadge(status);

  const start = (path) => {
    setSelectedPath(path);
    onConnect(path, { ownerApprovedMigration: approvedMigration });
  };

  return (
    <Card>
      <CardHeader className="gap-2 border-b border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Choose how to connect WhatsApp</CardTitle>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>
        <CardDescription>
          WhatsApp is optional. Your workspace, products, storefront, orders and
          customers work without it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 lg:grid-cols-3">
          {PATHS.map((path) => {
            const Icon = path.icon;
            const active = selectedPath === path.id;
            return (
              <div
                key={path.id}
                className={`flex h-full flex-col rounded-xl border p-4 ${
                  active ? 'border-brand-300 bg-brand-50/50' : 'border-slate-200 bg-white'
                }`}
              >
                <Icon className="h-5 w-5 text-brand-600" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-slate-900">{path.title}</p>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-500">
                  {path.description}
                </p>
                {path.id === 'regular_messenger' ? (
                  <label className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-600">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600"
                      checked={approvedMigration}
                      onChange={(event) => setApprovedMigration(event.target.checked)}
                    />
                    <span>
                      I understand that a personal WhatsApp number may need to change
                      app setup, and I approve checking my options only.
                    </span>
                  </label>
                ) : null}
                <Button
                  className="mt-4 w-full"
                  variant={active ? 'primary' : 'secondary'}
                  size="sm"
                  disabled={
                    !canManage ||
                    !canConnect ||
                    connecting ||
                    connected ||
                    (path.id === 'regular_messenger' && !approvedMigration)
                  }
                  onClick={() => start(path.id)}
                >
                  {connecting && active ? 'Opening Meta...' : 'Continue'}
                </Button>
              </div>
            );
          })}
        </div>

        {!canConnect ? (
          <p className="text-xs text-slate-500">
            Meta signup is not configured yet. You can keep working without WhatsApp.
          </p>
        ) : null}

        {progress?.externalAction ? (
          <p className="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
            {progress.externalAction}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-xs leading-relaxed text-slate-500">
            We never ask for your WhatsApp password or a verification code. Meta will
            ask you to approve the connection directly.
          </p>
          <Button variant="ghost" size="sm" onClick={onSkip} disabled={!canManage}>
            <Store className="h-4 w-4" aria-hidden="true" />
            Continue without WhatsApp
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { ImagePlus, Loader2, ScanSearch } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  ImageIntelligenceServiceError,
  listImageJobs,
  processImageJobs,
  searchProductImages,
} from '../../services/imageIntelligenceService';
import { fingerprintImageFile } from '../../utils/imageFingerprint';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { useAuth } from '../auth/authContext';

function errorMessage(error, fallback) {
  if (error instanceof ImageIntelligenceServiceError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function jobBadge(status) {
  if (status === 'processed') return { label: 'Processed', variant: 'success' };
  if (status === 'failed') return { label: 'Failed', variant: 'danger' };
  if (status === 'processing') return { label: 'Processing', variant: 'warning' };
  return { label: 'Queued', variant: 'brand' };
}

export default function ImageIntelligencePage() {
  const { activeBusiness, activeMembership } = useAuth();
  const businessId = activeBusiness?.id;
  const canManage = ['owner', 'admin', 'manager'].includes(activeMembership?.role);

  const [jobs, setJobs] = useState([]);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadJobs = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      setJobs(await listImageJobs(businessId));
      setError('');
    } catch (loadError) {
      setError(errorMessage(loadError, 'The image queue could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadJobs();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [loadJobs]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleFileChange = (event) => {
    const nextFile = event.target.files?.[0] ?? null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(nextFile);
    setPreviewUrl(nextFile ? URL.createObjectURL(nextFile) : '');
    setResults(null);
  };

  const handleProcess = async () => {
    if (!businessId || !canManage) return;
    setProcessing(true);
    setError('');
    setSuccess('');
    try {
      const result = await processImageJobs(businessId);
      setSuccess(
        `${result?.processed ?? 0} image${result?.processed === 1 ? '' : 's'} processed. ${
          result?.failed ?? 0
        } failed.`,
      );
      await loadJobs();
    } catch (processError) {
      setError(errorMessage(processError, 'Images could not be processed.'));
    } finally {
      setProcessing(false);
    }
  };

  const handleSearch = async () => {
    if (!businessId || !file) return;
    setSearching(true);
    setError('');
    setSuccess('');
    setResults(null);
    try {
      const fingerprint = await fingerprintImageFile(file);
      setResults(await searchProductImages(businessId, fingerprint.fingerprint));
    } catch (searchError) {
      setError(errorMessage(searchError, 'The image could not be searched.'));
    } finally {
      setSearching(false);
    }
  };

  if (!businessId) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-slate-900">Image intelligence</h1>
            <Badge variant="brand">Visual search</Badge>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Product photos are indexed locally for exact and near-duplicate search. Add an image
            provider later to enable descriptions, OCR and semantic embeddings.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={handleProcess}
          disabled={!canManage || processing || loading}
        >
          {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          Process queued images
        </Button>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Search by image</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1 file:text-sm file:font-medium"
            />
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Selected image preview"
                className="h-40 w-full rounded-lg border border-slate-200 object-contain"
              />
            ) : null}
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-xs text-slate-500">
                {file ? file.name : 'Choose a photo to find similar active products.'}
              </p>
              <Button onClick={handleSearch} disabled={!file || searching}>
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />}
                Find products
              </Button>
            </div>

            {results ? (
              results.length ? (
                <div className="space-y-3">
                  {results.map((result) => (
                    <div
                      key={`${result.product_id}-${result.content_hash}`}
                      className="rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <Link
                            to={`/products/${result.product_id}/edit`}
                            className="text-sm font-semibold text-slate-900 hover:text-brand-700"
                          >
                            {result.product_name}
                          </Link>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                            {result.description || result.product_description || 'No description yet.'}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <Badge variant="neutral">
                            {Math.max(0, Math.round(100 - result.fingerprint_distance))}% match
                          </Badge>
                          <p className="mt-1 text-xs font-medium text-slate-700">
                            {formatCurrency(Number(result.price ?? 0), { currency: result.currency })}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={ScanSearch}
                  title="No close matches"
                  description="Try a clearer product photo or process queued images first."
                />
              )
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Processing queue</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center py-10 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : jobs.length ? (
              <div className="divide-y divide-slate-100">
                {jobs.map((job) => (
                  <div key={job.id} className="flex items-start justify-between gap-3 py-3 first:pt-0">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {String(job.source ?? '')
                          .replaceAll('_', ' ')
                          .replace(/\b\w/g, (character) => character.toUpperCase())}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDateTime(job.created_at)} · {job.attempts} attempt
                        {job.attempts === 1 ? '' : 's'}
                      </p>
                      {job.error_message ? (
                        <p className="mt-1 text-xs text-rose-600">{job.error_message}</p>
                      ) : null}
                    </div>
                    <Badge variant={jobBadge(job.status).variant}>
                      {jobBadge(job.status).label}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={ImagePlus}
                title="No images queued"
                description="Uploaded product images and customer photos sent on WhatsApp are queued here."
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

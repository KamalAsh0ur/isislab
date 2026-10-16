import { t } from '../../i18n';

interface ErrorBannerProps {
  message: string | null;
  onDismiss?: () => void;
  onRetry?: () => void;
  className?: string;
}

export const ErrorBanner = ({ message, onDismiss, onRetry, className = '' }: ErrorBannerProps) => {
  if (!message) return null;
  return (
    <div
      role="alert"
      className={`bg-rose-50 border border-rose-200 rounded-xl p-4 flex justify-between items-start gap-4 ${className}`}
    >
      <p className="text-rose-800 text-sm font-medium">{message}</p>
      <div className="flex items-center gap-3 shrink-0">
        {onRetry && (
          <button
            onClick={onRetry}
            className="text-sm font-semibold text-rose-700 underline hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            {t('common.retry')}
          </button>
        )}
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="text-rose-500 hover:text-rose-700 text-lg leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
            aria-label={t('common.dismissError')}
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
};

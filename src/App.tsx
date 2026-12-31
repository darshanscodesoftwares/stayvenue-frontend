import { useTranslation } from '@/i18n/useLanguage';
import { Toaster } from 'react-hot-toast';
import { UpdateNotice } from '@/components/common/UpdateNotice';
import { env } from '@/config/env';
import { AppRoutes } from '@/routes/AppRoutes';

export default function App() {
  const t = useTranslation();
  if (!env.success) {
    const invalidFields = env.error.issues
      .map((issue) => issue.path.join('.'))
      .join(', ');

    return (
      <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-4 px-6">
        <h1 className="text-2xl font-semibold">
          {t('SRC configuration error')}
        </h1>
        <p>
          {t('Check the frontend environment variables {0}.', invalidFields)}
        </p>
      </main>
    );
  }

  return (
    <>
      <AppRoutes appName={env.data.VITE_APP_NAME} />
      <UpdateNotice />
      <Toaster />
    </>
  );
}

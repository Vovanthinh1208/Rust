import { Outlet } from 'react-router';
import { BrandMark } from './BrandMark';

export const AuthLayout = () => (
  <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-10">
    <BrandMark />
    <Outlet />
  </main>
);

import type { ComponentType } from 'react';
import { createBrowserRouter } from 'react-router';
import {
  ForgotPasswordPage,
  LoginPage,
  RequireAuth,
  RequireGuest,
  ResetPasswordPage,
  SignupPage,
  VerifyEmailPage,
} from '@/modules/auth';
import { NotificationsPage } from '@/modules/notifications';
import {
  OrganizationLayout,
  OrganizationOverviewPage,
  OrganizationsPage,
  RequireOrganizationOwner,
} from '@/modules/organizations';
import { AppShell } from '../layouts/AppShell';
import { AuthLayout } from '../layouts/AuthLayout';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RouteErrorPage } from '../pages/RouteErrorPage';

/** Loads a module's page on first visit, so each module ships in its own chunk. */
const page =
  <Module,>(load: () => Promise<Module>, pick: (module: Module) => ComponentType) =>
  async () => ({
    Component: pick(await load()),
  });
const posts = () => import('@/modules/posts');
const apiAccess = () => import('@/modules/api-access');

/**
 * Route table. Mail links from the API use `PUBLIC_URL/verify-email#token=` and
 * `PUBLIC_URL/reset-password#token=`; those two pages work signed in or out.
 */
export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: 'verify-email', element: <VerifyEmailPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
          {
            element: <RequireGuest />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'signup', element: <SignupPage /> },
              { path: 'forgot-password', element: <ForgotPasswordPage /> },
            ],
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            errorElement: <RouteErrorPage />,
            children: [
              {
                index: true,
                lazy: page(
                  () => import('@/modules/dashboard'),
                  (m) => m.DashboardPage,
                ),
              },
              {
                path: 'account',
                lazy: page(
                  () => import('@/modules/account'),
                  (m) => m.AccountPage,
                ),
              },
              { path: 'notifications', element: <NotificationsPage /> },
              { path: 'organizations', element: <OrganizationsPage /> },
              {
                path: 'organizations/:organizationId',
                element: <OrganizationLayout />,
                children: [
                  { index: true, element: <OrganizationOverviewPage /> },
                  { path: 'posts', lazy: page(posts, (m) => m.PostsPage) },
                  { path: 'posts/new', lazy: page(posts, (m) => m.NewPostPage) },
                  { path: 'posts/:postId', lazy: page(posts, (m) => m.PostDetailPage) },
                  { path: 'posts/:postId/edit', lazy: page(posts, (m) => m.EditPostPage) },
                  {
                    path: 'members',
                    lazy: page(
                      () => import('@/modules/users'),
                      (m) => m.MembersPage,
                    ),
                  },
                  {
                    path: 'files',
                    lazy: page(
                      () => import('@/modules/files'),
                      (m) => m.FilesPage,
                    ),
                  },
                  {
                    element: <RequireOrganizationOwner />,
                    children: [
                      { path: 'api-clients', lazy: page(apiAccess, (m) => m.ApiClientsPage) },
                      {
                        path: 'api-clients/:clientId',
                        lazy: page(apiAccess, (m) => m.ApiClientDetailPage),
                      },
                    ],
                  },
                ],
              },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]);

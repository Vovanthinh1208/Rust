import type { components } from './schema';

/** Response and request schemas generated from `docs/openapi.json` (`npm run api:types`). */
export type Schemas = components['schemas'];

/** Every cursor list in the API returns this shape. See docs/api.md "Pagination and updates". */
export type CursorPage<T> = { items: T[]; next_cursor?: string | null };

/** Query input of cursor lists (`PaginationQuery` in src/http/v1/pagination.rs). */
export type CursorPageQuery = { limit?: number; cursor?: string | null };

/** Query input of post and profile search (`SearchQuery` in src/http/v1/pagination.rs). */
export type SearchPageQuery = { q: string; page?: number; per_page?: number };

export const DEFAULT_PAGE_LIMIT = 25;

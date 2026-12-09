import {
  apiRequest,
  endpoints,
  type CursorPage,
  type CursorPageQuery,
  type Schemas,
  type SearchPageQuery,
} from '@/services/api';

export type Post = Schemas['PostOutput'];
export type PostInput = Schemas['PostInput'];
export type PostListState = Schemas['PostStateInput'];
export type PostSearchResult = Schemas['PostSearchOutput'];
export type Comment = Schemas['CommentOutput'];

export const postsApi = {
  /** `state` defaults to `published` on the server; `draft` lists drafts the actor may read. */
  list: (
    organizationId: string,
    query: CursorPageQuery & { state?: PostListState },
    signal?: AbortSignal,
  ) => apiRequest<CursorPage<Post>>(endpoints.posts.root(organizationId), { query, signal }),
  search: (organizationId: string, query: SearchPageQuery, signal?: AbortSignal) =>
    apiRequest<PostSearchResult>(endpoints.posts.search(organizationId), { query, signal }),
  get: (organizationId: string, postId: string, signal?: AbortSignal) =>
    apiRequest<Post>(endpoints.posts.one(organizationId, postId), { signal }),
  /** Creation sends `expected_version: 0`. */
  create: (organizationId: string, input: PostInput) =>
    apiRequest<Post>(endpoints.posts.root(organizationId), { method: 'POST', body: input }),
  /** Full update; `expected_version` is the current version. A stale version returns 409. */
  update: (organizationId: string, postId: string, input: PostInput) =>
    apiRequest<Post>(endpoints.posts.one(organizationId, postId), { method: 'PUT', body: input }),
  remove: (organizationId: string, postId: string, expectedVersion: number) =>
    apiRequest<void>(endpoints.posts.one(organizationId, postId), {
      method: 'DELETE',
      query: { expected_version: expectedVersion },
    }),
  listComments: (
    organizationId: string,
    postId: string,
    query: CursorPageQuery,
    signal?: AbortSignal,
  ) =>
    apiRequest<CursorPage<Comment>>(endpoints.posts.comments(organizationId, postId), {
      query,
      signal,
    }),
  createComment: (organizationId: string, postId: string, body: string) =>
    apiRequest<Comment>(endpoints.posts.comments(organizationId, postId), {
      method: 'POST',
      body: { body },
    }),
  removeComment: (
    organizationId: string,
    postId: string,
    commentId: string,
    expectedVersion: number,
  ) =>
    apiRequest<void>(endpoints.posts.comment(organizationId, postId, commentId), {
      method: 'DELETE',
      query: { expected_version: expectedVersion },
    }),
};

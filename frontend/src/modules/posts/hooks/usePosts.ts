import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCursorList } from '@/shared/hooks/useCursorList';
import { postsApi, type PostInput, type PostListState } from '../api/posts.api';

export const postKeys = {
  all: (organizationId: string) => ['posts', organizationId] as const,
  list: (organizationId: string, state: PostListState) =>
    [...postKeys.all(organizationId), 'list', state] as const,
  search: (organizationId: string, q: string, page: number) =>
    [...postKeys.all(organizationId), 'search', q, page] as const,
  detail: (organizationId: string, postId: string) =>
    [...postKeys.all(organizationId), 'detail', postId] as const,
  comments: (organizationId: string, postId: string) =>
    [...postKeys.detail(organizationId, postId), 'comments'] as const,
};

export const SEARCH_PAGE_SIZE = 20;

export const usePostList = (organizationId: string, state: PostListState) =>
  useCursorList({
    queryKey: postKeys.list(organizationId, state),
    fetchPage: (query, signal) => postsApi.list(organizationId, { ...query, state }, signal),
  });

export const usePostSearch = (organizationId: string, q: string, page: number) =>
  useQuery({
    queryKey: postKeys.search(organizationId, q, page),
    queryFn: ({ signal }) =>
      postsApi.search(organizationId, { q, page, per_page: SEARCH_PAGE_SIZE }, signal),
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
  });

export const usePost = (organizationId: string, postId: string) =>
  useQuery({
    queryKey: postKeys.detail(organizationId, postId),
    queryFn: ({ signal }) => postsApi.get(organizationId, postId, signal),
  });

export const useSavePost = (organizationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { postId?: string; body: PostInput }) =>
      input.postId
        ? postsApi.update(organizationId, input.postId, input.body)
        : postsApi.create(organizationId, input.body),
    onSuccess: (post) => {
      queryClient.setQueryData(postKeys.detail(organizationId, post.id), post);
      void queryClient.invalidateQueries({ queryKey: [...postKeys.all(organizationId), 'list'] });
      void queryClient.invalidateQueries({ queryKey: [...postKeys.all(organizationId), 'search'] });
    },
  });
};

export const useDeletePost = (organizationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { postId: string; expectedVersion: number }) =>
      postsApi.remove(organizationId, input.postId, input.expectedVersion),
    onSuccess: (_result, input) => {
      queryClient.removeQueries({ queryKey: postKeys.detail(organizationId, input.postId) });
      void queryClient.invalidateQueries({ queryKey: postKeys.all(organizationId) });
    },
  });
};

export const useComments = (organizationId: string, postId: string) =>
  useCursorList({
    queryKey: postKeys.comments(organizationId, postId),
    fetchPage: (query, signal) => postsApi.listComments(organizationId, postId, query, signal),
  });

export const useCommentMutations = (organizationId: string, postId: string) => {
  const queryClient = useQueryClient();
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: postKeys.comments(organizationId, postId) });
  return {
    create: useMutation({
      mutationFn: (body: string) => postsApi.createComment(organizationId, postId, body),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (input: { commentId: string; expectedVersion: number }) =>
        postsApi.removeComment(organizationId, postId, input.commentId, input.expectedVersion),
      onSuccess: refresh,
    }),
  };
};

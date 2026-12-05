// Where a memo lives: the homepage at /, site pages like /schedule at their own path, and
// the rest under /memos. Site pages are organizer-edited.
type Located = { home?: boolean; page?: string; slug?: string; _id: string };

export const isSitePage = (m: { home?: boolean; page?: string }) => !!m.home || !!m.page;

export const memoPath = (m: Located) =>
  m.home ? "/" : m.page ? `/${m.page}` : `/memos/${m.slug ?? m._id}`;

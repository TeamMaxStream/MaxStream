import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaItem, MediaType } from "../types";

const MAX_PAGES = 500;

function itemKey(item: MediaItem, fallbackType?: MediaType): string {
  const type = item.media_type || fallbackType || "movie";
  return `${type}-${item.id}`;
}

export function mergeUniqueItems(
  existing: MediaItem[],
  incoming: MediaItem[],
  fallbackType?: MediaType,
): MediaItem[] {
  const seen = new Set(existing.map((item) => itemKey(item, fallbackType)));
  const merged = [...existing];
  for (const item of incoming) {
    const key = itemKey(item, fallbackType);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

export function usePagedList(
  listKey: string,
  fetchPage: (page: number) => Promise<MediaItem[]>,
  mediaType?: MediaType,
) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(true);

  const pageRef = useRef(1);
  const busyRef = useRef(false);
  const hasMoreRef = useRef(true);
  const generationRef = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const typeRef = useRef(mediaType);
  typeRef.current = mediaType;

  useEffect(() => {
    const generation = ++generationRef.current;
    pageRef.current = 1;
    busyRef.current = false;
    hasMoreRef.current = true;
    setItems([]);
    setError("");
    setLoading(true);
    setLoadingMore(false);
    setHasMore(true);

    fetchRef.current(1)
      .then((list) => {
        if (generation !== generationRef.current) return;
        const merged = mergeUniqueItems([], list, typeRef.current);
        setItems(merged);
        hasMoreRef.current = merged.length > 0;
        setHasMore(hasMoreRef.current);
      })
      .catch((err: Error) => {
        if (generation !== generationRef.current) return;
        hasMoreRef.current = false;
        setHasMore(false);
        setError(err.message || "Could not load titles.");
      })
      .finally(() => {
        if (generation !== generationRef.current) return;
        setLoading(false);
      });
  }, [listKey]);

  const loadMore = useCallback(async () => {
    if (busyRef.current || !hasMoreRef.current) return;
    const generation = generationRef.current;
    const nextPage = pageRef.current + 1;
    if (nextPage > MAX_PAGES) {
      hasMoreRef.current = false;
      setHasMore(false);
      return;
    }
    busyRef.current = true;
    setLoadingMore(true);
    try {
      const list = await fetchRef.current(nextPage);
      if (generation !== generationRef.current) return;
      setItems((prev) => {
        const merged = mergeUniqueItems(prev, list, typeRef.current);
        const grew = merged.length > prev.length;
        if (!grew || list.length === 0) {
          hasMoreRef.current = false;
          setHasMore(false);
        } else {
          pageRef.current = nextPage;
        }
        return merged;
      });
    } catch {
      // Keep hasMore so the user can retry with the Load more button.
    } finally {
      if (generation === generationRef.current) {
        busyRef.current = false;
        setLoadingMore(false);
      }
    }
  }, []);

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { rootMargin: "500px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, loading, items.length, hasMore]);

  return { items, loading, loadingMore, error, hasMore, loadMore, sentinelRef };
}

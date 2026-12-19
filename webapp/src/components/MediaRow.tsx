import { useRef } from "react";
import { Link } from "react-router-dom";
import type { MediaItem, MediaType } from "../types";
import MediaCard from "./MediaCard";
import { ChevronLeftIcon, ChevronRightIcon } from "./AppIcon";

interface Props {
  title: string;
  items: MediaItem[];
  mediaType?: MediaType;
  loading?: boolean;
  seeMoreTo?: string;
}

export default function MediaRow({ title, items, mediaType, loading, seeMoreTo }: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(el.clientWidth * 0.8, 300), behavior: "smooth" });
  };

  if (!loading && items.length === 0) return null;

  return (
    <section className="media-row">
      <div className="row-head">
        <h2>{title}</h2>
        <div className="row-head-actions">
          {seeMoreTo && !loading && (
            <Link className="text-link row-see-more" to={seeMoreTo}>
              See more
            </Link>
          )}
          <div className="row-arrows">
            <button
              type="button"
              className="icon-button"
              onClick={() => scroll(-1)}
              aria-label={`Scroll ${title} left`}
            >
              <ChevronLeftIcon />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => scroll(1)}
              aria-label={`Scroll ${title} right`}
            >
              <ChevronRightIcon />
            </button>
          </div>
        </div>
      </div>
      <div className="row-scroller" ref={scrollerRef}>
        {loading
          ? Array.from({ length: 8 }).map((_, index) => (
              <div className="media-card skeleton-card" key={index}>
                <div className="skeleton-poster" />
                <div className="skeleton-line" />
                <div className="skeleton-line short" />
              </div>
            ))
          : items.map((item) => (
              <MediaCard
                key={`${item.media_type || mediaType || "movie"}-${item.id}`}
                item={item}
                mediaType={mediaType || (item.media_type as MediaType | undefined)}
              />
            ))}
      </div>
    </section>
  );
}

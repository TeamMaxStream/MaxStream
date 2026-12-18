import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { MediaItem } from "../types";
import {
  backdropUrl,
  itemMediaType,
  itemTitle,
  itemYear,
} from "../lib/tmdb";
import { detailsPath, resumePath } from "../lib/navigation";
import { InfoIcon, PlayIcon } from "./AppIcon";

interface Props {
  items: MediaItem[];
  loading?: boolean;
}

export default function HeroBanner({ items, loading }: Props) {
  const [index, setIndex] = useState(0);
  const slides = items.slice(0, 5);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % slides.length),
      9000,
    );
    return () => window.clearInterval(timer);
  }, [slides.length]);

  useEffect(() => {
    if (index >= slides.length) setIndex(0);
  }, [slides.length, index]);

  if (loading) {
    return (
      <section className="hero hero-loading">
        <div className="hero-content">
          <div className="skeleton-line wide" />
          <div className="skeleton-line" />
          <div className="skeleton-line short" />
          <div className="skeleton-line short" />
        </div>
      </section>
    );
  }

  if (slides.length === 0) return null;
  const item = slides[index];
  const mediaType = itemMediaType(item);
  const backdrop = backdropUrl(item.backdrop_path, "original");
  const title = itemTitle(item);
  const year = itemYear(item);

  return (
    <section className="hero">
      {backdrop && (
        <img
          key={`${item.id}-${index}`}
          className="hero-backdrop"
          src={backdrop}
          alt=""
          aria-hidden="true"
        />
      )}
      <div className="hero-shade" />
      <div className="hero-content">
        <span className="hero-kicker">
          {mediaType === "tv" ? "Series" : "Movie"} · Featured
        </span>
        <h1>{title}</h1>
        <div className="hero-meta">
          {item.vote_average ? (
            <span className="hero-rating">★ {item.vote_average.toFixed(1)}</span>
          ) : null}
          {year && <span>{year}</span>}
          {mediaType === "tv" && item.first_air_date && (
            <span>First aired {item.first_air_date}</span>
          )}
        </div>
        {item.overview && <p className="hero-overview">{item.overview}</p>}
        <div className="hero-actions">
          <Link className="button primary" to={resumePath(item)}>
            <PlayIcon width={18} height={18} />
            Play
          </Link>
          <Link className="button secondary" to={detailsPath(mediaType, item.id)}>
            <InfoIcon width={18} height={18} />
            More Info
          </Link>
        </div>
      </div>
      {slides.length > 1 && (
        <div className="hero-dots" role="tablist" aria-label="Featured titles">
          {slides.map((slide, slideIndex) => (
            <button
              key={slide.id}
              type="button"
              className={slideIndex === index ? "active" : ""}
              aria-label={`Show ${itemTitle(slide)}`}
              aria-selected={slideIndex === index}
              onClick={() => setIndex(slideIndex)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

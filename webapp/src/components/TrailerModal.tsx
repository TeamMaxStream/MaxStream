import { CloseIcon } from "./AppIcon";

interface Props {
  trailerKey: string;
  title: string;
  onClose: () => void;
}

export default function TrailerModal({ trailerKey, title, onClose }: Props) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} trailer`}
      onClick={onClose}
    >
      <div className="trailer-modal" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          className="icon-button modal-close"
          onClick={onClose}
          aria-label="Close trailer"
        >
          <CloseIcon />
        </button>
        <div className="trailer-frame">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&rel=0`}
            title={`${title} trailer`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      </div>
    </div>
  );
}

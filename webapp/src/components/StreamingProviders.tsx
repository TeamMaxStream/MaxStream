import { Link } from "react-router-dom";
import { STREAMING_PROVIDERS, providerLogoUrl } from "../lib/providers";

export default function StreamingProviders() {
  return (
    <section className="media-row streaming-providers">
      <div className="row-head">
        <h2>Streaming Providers</h2>
      </div>
      <div className="providers-row">
        {STREAMING_PROVIDERS.map((provider) => (
          <Link
            key={provider.id}
            className="provider-card"
            to={`/provider/${provider.id}`}
            style={{ background: provider.color }}
            aria-label={`${provider.name} titles`}
          >
            <span className="provider-logo">
              <img
                src={providerLogoUrl(provider.logoPath)}
                alt=""
                loading="lazy"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
              <span className="provider-initial">{provider.name.slice(0, 1)}</span>
            </span>
            <span className="provider-name">{provider.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

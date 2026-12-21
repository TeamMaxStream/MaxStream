export interface PageMeta {
  title: string;
  description?: string;
  image?: string;
  url?: string;
}

export function applyPageMeta(meta: PageMeta): void {
  if (typeof document === "undefined") return;
  document.title = meta.title ? `${meta.title} | MaxStream` : "MaxStream";

  const setMeta = (name: string, content: string, attr: "name" | "property" = "name") => {
    let element = document.querySelector(`meta[${attr}="${name}"]`) as HTMLMetaElement | null;
    if (!element) {
      element = document.createElement("meta");
      element.setAttribute(attr, name);
      document.head.appendChild(element);
    }
    element.content = content;
  };

  if (meta.description) {
    setMeta("description", meta.description);
    setMeta("og:description", meta.description, "property");
  }
  if (meta.image) {
    setMeta("og:image", meta.image, "property");
    setMeta("twitter:image", meta.image);
  }
  if (meta.url) {
    setMeta("og:url", meta.url, "property");
  }
  setMeta("og:title", meta.title, "property");
  setMeta("twitter:title", meta.title);
  setMeta("twitter:card", "summary_large_image");
}
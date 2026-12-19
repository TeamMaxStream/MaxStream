export interface StreamingProvider {
  id: number;
  name: string;
  color: string;
  logoPath: string;
}

// Same providers the mobile app shows on its home screen.
export const STREAMING_PROVIDERS: StreamingProvider[] = [
  {
    id: 8,
    name: "Netflix",
    color: "#E50914",
    logoPath: "/pbpMk2JmcoNnQwx5JGpXngfoWtp.jpg",
  },
  {
    id: 9,
    name: "Prime Video",
    color: "#00A8E1",
    logoPath: "/pvske1MyAoymrs5bguRfVqYiM9a.jpg",
  },
  {
    id: 337,
    name: "Disney+",
    color: "#113CCF",
    logoPath: "/97yvRBw1GzX7fXprcF80er19ot.jpg",
  },
  {
    id: 15,
    name: "Hulu",
    color: "#1CE783",
    logoPath: "/bxBlRPEPpMVDc4jMhSrTf2339DW.jpg",
  },
  {
    id: 350,
    name: "Apple TV",
    color: "#1F1F1F",
    logoPath: "/mcbz1LgtErU9p4UdbZ0rG6RTWHX.jpg",
  },
  {
    id: 1899,
    name: "HBO Max",
    color: "#542DBF",
    logoPath: "/jbe4gVSfRlbPTdESXhEKpornsfu.jpg",
  },
  {
    id: 386,
    name: "Peacock",
    color: "#1B365D",
    logoPath: "/2aGrp1xw3qhwCYvNGAJZPdjfeeX.jpg",
  },
  {
    id: 582,
    name: "Paramount+",
    color: "#0064FF",
    logoPath: "/5qda0qKT6I1tm5EUOlw3YqQ5w.jpg",
  },
  {
    id: 526,
    name: "AMC+",
    color: "#1A1A1A",
    logoPath: "/ovmu6uot1XVvsemM2dDySXLiX57.jpg",
  },
];

export function providerLogoUrl(logoPath: string): string {
  return `https://image.tmdb.org/t/p/w92${logoPath}`;
}

export function findProvider(id: string | number): StreamingProvider | undefined {
  return STREAMING_PROVIDERS.find((provider) => String(provider.id) === String(id));
}

export const config = { runtime: "edge" };

export default async function handler(): Promise<Response> {
  const APP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0 /OS.GatuNewTV v1.0";
  const h: Record<string, string> = {
    "User-Agent": APP_UA,
    "X-Requested-With": "NetmirrorNewTV v1.0",
    Accept: "application/json, text/plain, */*",
    Ott: "pv",
    Referer: "https://net89.cc/",
    Usertoken: "none",
  };
  const out: Record<string, any> = {};
  const probe = async (name: string, url: string, headers: Record<string, string>) => {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
      const b = await r.text();
      out[name] = { status: r.status, ct: r.headers.get("content-type"), body: b.slice(0, 260).replace(/\s+/g, " ") };
    } catch (e: any) {
      out[name] = { err: String(e?.message || e).slice(0, 120) };
    }
  };
  await probe("checknewtv", "https://mobiledetect.app/checknewtv.php", h);
  await probe("search_pv", "https://tv.imgcdn.kim/newtv/search.php?s=Inception", h);
  await probe("search_nf", "https://tv.imgcdn.kim/newtv/search.php?s=Inception", { ...h, Ott: "nf" });
  await probe("master_nf", "https://tv.imgcdn.kim/newtv/hls/nf/70131314.m3u8", { ...h, Accept: "*/*" });
  await probe("master_pv", "https://tv.imgcdn.kim/newtv/hls/pv/0HBUB1JMA08CJWY8V76RCRPTSP.m3u8", { ...h, Accept: "*/*" });
  await probe("http_search", "http://tv.imgcdn.kim/newtv/search.php?s=Inception", h);
  return new Response(JSON.stringify(out, null, 2), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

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
  const yxTarget = encodeURIComponent("https://tv.imgcdn.kim/newtv/hls/nf/70131314.m3u8");
  try {
    const r1 = await fetch(`https://translate.yandex.com/translate?url=${yxTarget}&lang=en`, {
      headers: { "User-Agent": APP_UA, Referer: "https://net89.cc/" },
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
    });
    const loc = r1.headers.get("location") || "";
    const r2 = loc ? await fetch(loc, { headers: { "User-Agent": APP_UA, Referer: "https://net89.cc/" }, signal: AbortSignal.timeout(12000) }) : null;
    const b2 = r2 ? await r2.text() : "";
    out["yandex_master"] = { s1: r1.status, loc: loc.slice(0, 120), s2: r2?.status, ct2: r2?.headers.get("content-type"), body2: b2.slice(0, 160).replace(/\s+/g, " ") };
  } catch (e: any) {
    out["yandex_master"] = { err: String(e?.message || e).slice(0, 120) };
  }
  return new Response(JSON.stringify(out, null, 2), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

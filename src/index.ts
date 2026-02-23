import * as fs from "fs";
import * as path from "path";

interface SearchResult {
  link: string;
  anchor: string;
  snippet: string;
}
interface ParsedPage {
  results: SearchResult[];
  nextPageUrl: string | null;
}

async function fetchWithPuppeteer(query: string): Promise<string> {
  let puppeteer: typeof import("puppeteer");
  try {
    puppeteer = await import("puppeteer");
  } catch {
    throw new Error(
      "Puppeteer не установлен. Запустите:\n  npm install puppeteer",
    );
  }

  console.log("🚀  Запускаю браузер (Chromium) …");
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-blink-features=AutomationControlled",
    ],
  });

  try {
    const page = await browser.newPage();

    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    );
    await page.setExtraHTTPHeaders({ "Accept-Language": "en-US,en;q=0.9" });

    const url = `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=en&gl=us&num=10`;
    console.log(`🌐  Открываю: ${url}`);

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });

    const consentSelectors = [
      "#L2AGLb",
      'button[aria-label="Accept all"]',
      'button[aria-label="Alle akzeptieren"]',
      "form:nth-child(2) button",
      "button.tHlp8d",
    ];
    for (const sel of consentSelectors) {
      try {
        await page.waitForSelector(sel, { timeout: 3000 });
        console.log(`🍪  Принимаю cookie-consent (${sel}) …`);
        await page.click(sel);
        await page
          .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 10000 })
          .catch(() => {});
        break;
      } catch {}
    }

    let found = false;
    for (const sel of ["h3", "#search", "#rso", ".g", "#main"]) {
      try {
        await page.waitForSelector(sel, { timeout: 8000 });
        found = true;
        console.log(`✅  Найден селектор: ${sel}`);
        break;
      } catch {}
    }
    if (!found) {
      const dbgHtml = await page.content();
      fs.writeFileSync(
        path.join(__dirname, "google_search.html"),
        dbgHtml,
        "utf-8",
      );
      throw new Error(
        "Не удалось дождаться результатов поиска.\n" +
          "Исходник сохранён в src/google_search.html — запустите debug:\n" +
          "  npx ts-node src/debug.ts src/google_search.html\n\n" +
          "Или сохраните страницу вручную из браузера:\n" +
          "  npx ts-node src/index.ts путь/к/файлу.html",
      );
    }

    const html = await page.content();
    console.log(`✅  Страница загружена (${html.length} символов)`);
    return html;
  } finally {
    await browser.close();
  }
}

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeGoogleUrl(raw: string): string {
  const m = raw.match(/[?&](?:q|url)=(https?[^&]+)/);
  if (m) {
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return m[1];
    }
  }
  return raw;
}

function csvField(v: string): string {
  return `"${v.replace(/"/g, '""')}"`;
}

function parseGoogleResults(html: string): ParsedPage {
  const results: SearchResult[] = [];
  const seen = new Set<string>();

  const re =
    /<a\s[^>]*href="((?:https?:\/\/(?!(?:www\.)?google\.[^\/\s"]+\/)[^"#\s]+)|(?:\/url\?[^"]+))"[^>]*>((?:(?!<\/a>)[\s\S]){0,800}?)<h3[^>]*>([\s\S]*?)<\/h3>/gi;

  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const rawLink = m[1];
    if (seen.has(rawLink)) continue;
    const anchor = stripHtml(m[3]);
    if (!anchor || anchor.length < 3) continue;
    seen.add(rawLink);

    const link = rawLink.startsWith("/url")
      ? decodeGoogleUrl(rawLink)
      : rawLink;

    const after = html.slice(
      m.index + m[0].length,
      m.index + m[0].length + 2000,
    );
    let snippet = "";

    const snipRe =
      /class="[^"]*(?:VwiC3b|aCOpRe|yXK7lf|lEBKkf|hgKElc|s3v9rd|st\b)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span)>/i;
    const sm = snipRe.exec(after);
    if (sm) {
      snippet = stripHtml(sm[1]);
    } else {
      for (const sp of after.matchAll(
        /<(?:span|div)[^>]*>([\s\S]*?)<\/(?:span|div)>/gi,
      )) {
        const t = stripHtml(sp[1]);
        if (t.length > 50) {
          snippet = t;
          break;
        }
      }
    }

    results.push({ link, anchor, snippet });
  }

  let nextPageUrl: string | null = null;
  const nm =
    /id="pnnext"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*id="pnnext"/i.exec(
      html,
    ) ||
    /aria-label="Next"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*aria-label="Next"/i.exec(
      html,
    );
  if (nm) {
    const raw = (nm[1] || nm[2]).replace(/&amp;/g, "&");
    nextPageUrl = raw.startsWith("http") ? raw : `https://www.google.com${raw}`;
  }

  return { results, nextPageUrl };
}

function writeCsv(
  results: SearchResult[],
  nextPageUrl: string | null,
  out: string,
): void {
  const lines = [
    ["link", "anchor", "snippet"].map(csvField).join(","),
    ...results.map((r) =>
      [r.link, r.anchor, r.snippet].map(csvField).join(","),
    ),
    [nextPageUrl ?? "(no next page)", "NEXT_PAGE", ""].map(csvField).join(","),
  ];

  fs.writeFileSync(out, "\uFEFF" + lines.join("\n"), "utf-8");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dir = __dirname;
  const csvFile = path.join(dir, "results.csv");

  let html: string;

  const maybeFile = args[0];
  if (maybeFile && fs.existsSync(maybeFile)) {
    console.log(`📄  Читаю файл: ${maybeFile}`);
    html = fs.readFileSync(maybeFile, "utf-8");
  } else {
    const query = maybeFile ?? "get taxi";
    try {
      html = await fetchWithPuppeteer(query);
    } catch (err: unknown) {
      console.error(`\n❌  ${(err as Error).message}`);
      process.exit(1);
    }

    const htmlOut = path.join(dir, "google_search.html");
    fs.writeFileSync(htmlOut, html, "utf-8");
    console.log(`💾  Исходник сохранён: ${htmlOut}`);
  }

  console.log("🔍  Парсю результаты …");
  const { results, nextPageUrl } = parseGoogleResults(html);

  if (results.length === 0) {
    console.warn(
      "\n⚠️  Найдено 0 результатов.\n" +
        "    Запустите debug для диагностики:\n" +
        "    npx ts-node src/debug.ts src/google_search.html",
    );
  } else {
    console.log(`\n✅  Найдено: ${results.length} результат(ов)\n`);
    results.forEach((r, i) => {
      console.log(`[${i + 1}] ${r.anchor}`);
      console.log(`    URL: ${r.link}`);
      console.log(
        `    📝: ${r.snippet.slice(0, 100)}${r.snippet.length > 100 ? "…" : ""}`,
      );
    });
  }

  console.log(`\n🔗  Следующая страница: ${nextPageUrl ?? "(не найдена)"}`);
  writeCsv(results, nextPageUrl, csvFile);
  console.log(`📊  CSV сохранён: ${csvFile}`);
}

main();

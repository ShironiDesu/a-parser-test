import * as fs from "fs";
import * as path from "path";

const filePath = process.argv[2] ?? path.join(__dirname, "google_search.html");

if (!fs.existsSync(filePath)) {
  console.error(`Файл не найден: ${filePath}`);
  process.exit(1);
}

const html = fs.readFileSync(filePath, "utf-8");

console.log(`\n📄 Файл: ${filePath}`);
console.log(`📏 Размер: ${html.length} символов\n`);

// Что за страница?
if (/consent\.google\./i.test(html))       console.log("⚠️  ТИП: CONSENT (страница согласия Google)");
else if (/recaptcha|captcha/i.test(html))  console.log("⚠️  ТИП: CAPTCHA");
else if (/<h3/i.test(html))                console.log("✅  ТИП: Страница с результатами (есть <h3>)");
else                                       console.log("❓  ТИП: Неизвестно");

// Считаем ключевые теги
const count = (re: RegExp) => (html.match(re) || []).length;
console.log(`\n🔢 Статистика тегов:`);
console.log(`   <h3>          : ${count(/<h3/gi)}`);
console.log(`   <a href="http : ${count(/<a[^>]+href="https?/gi)}`);
console.log(`   <a href="/url : ${count(/<a[^>]+href="\/url/gi)}`);
console.log(`   class="g"     : ${count(/class="[^"]*\bg\b/gi)}`);
console.log(`   data-ved      : ${count(/data-ved/gi)}`);
console.log(`   yuRUbf        : ${count(/yuRUbf/gi)}`);
console.log(`   VwiC3b        : ${count(/VwiC3b/gi)}`);

// Первые 8 ссылок в файле
const links = html.match(/href="([^"]{10,})"/gi)?.slice(0, 8) ?? [];
console.log(`\n🔗 Первые ссылки в файле:`);
links.forEach(l => console.log(`   ${l}`));

// Первый <h3> если есть
const h3 = html.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
if (h3) console.log(`\n📌 Первый <h3>: ${h3[0].slice(0, 200)}`);

// Первые 1500 символов HTML
console.log(`\n── Начало HTML (первые 1500 символов) ──────────────────────`);
console.log(html.slice(0, 1500).replace(/\s+/g, " "));
console.log(`────────────────────────────────────────────────────────────\n`);
